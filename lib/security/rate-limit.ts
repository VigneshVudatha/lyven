import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

export type RateLimitFailureMode = 'fail-closed' | 'fail-open';
export type RateLimitWindow = `${number} s` | `${number} m` | `${number} h`;

export interface RateLimitConfig {
  endpoint: string;
  identifier: string;
  limit: number;
  window: RateLimitWindow;
  windowMs: number;
  failureMode: RateLimitFailureMode;
  limiterOverride?: {
    limit: (key: string) => Promise<{
      success: boolean;
      limit: number;
      remaining: number;
      reset: number;
    }>;
  };
  isProductionOverride?: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  status: 200 | 429 | 503;
  limit: number;
  remaining: number;
  reset: number;
  retryAfterSeconds?: number;
  degraded?: boolean;
  localFallbackUsed?: boolean;
  error?: string;
}

let cachedRedis: Redis | null = null;
const cachedLimiters = new Map<string, Ratelimit>();
const localDevBuckets = new Map<string, number[]>();

export function isProductionEnvironment(override?: boolean): boolean {
  if (typeof override === 'boolean') return override;
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV)
  );
}

export function isRedisConfigured(): boolean {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || '';
  if (!url || !token) return false;
  if (
    url.includes('placeholder') ||
    url.includes('your-') ||
    token.includes('placeholder') ||
    token.includes('your-')
  ) {
    return false;
  }
  return url.startsWith('https://');
}

function getRedisClient(): Redis {
  if (!cachedRedis) {
    cachedRedis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!.trim(),
      token: process.env.UPSTASH_REDIS_REST_TOKEN!.trim(),
    });
  }
  return cachedRedis;
}

function getUpstashLimiter(endpoint: string, limit: number, window: RateLimitWindow): Ratelimit {
  const cacheKey = `${endpoint}:${limit}:${window}`;
  let limiter = cachedLimiters.get(cacheKey);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: getRedisClient(),
      limiter: Ratelimit.slidingWindow(limit, window),
      prefix: `lyven:rl:${endpoint}`,
      analytics: false,
    });
    cachedLimiters.set(cacheKey, limiter);
  }
  return limiter;
}

function isValidIpToken(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 64) return false;
  return /^[0-9a-fA-F:.]+$/.test(v);
}

/**
 * Safely extract client IP using trusted Vercel proxy headers.
 * Never blindly trusts client-spoofable leftmost x-forwarded-for values.
 */
export function extractClientIp(req: Request): string {
  // 1. Trusted single-IP header injected by Vercel Edge
  const vercelRealIp = req.headers.get('x-real-ip')?.trim();
  if (vercelRealIp && isValidIpToken(vercelRealIp)) {
    return vercelRealIp;
  }

  // 2. Trusted Vercel edge forwarding header
  const vercelForwarded = req.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const parts = vercelForwarded
      .split(',')
      .map((s) => s.trim())
      .filter(isValidIpToken);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  // 3. Cloudflare header (checked only after Vercel trusted headers)
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp && isValidIpToken(cfIp)) {
    return cfIp;
  }

  // 4. Fallback to rightmost x-forwarded-for entry (proxy-appended, not client-spoofed leftmost)
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff
      .split(',')
      .map((s) => s.trim())
      .filter(isValidIpToken);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  return 'unknown';
}

/**
 * Clearly identified LOCAL-ONLY development sliding-window fallback.
 * Never used in production environments.
 */
function runLocalDevFallback(
  endpoint: string,
  identifier: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const key = `localdev:${endpoint}:${identifier}`;
  const cutoff = now - windowMs;
  const timestamps = (localDevBuckets.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= limit) {
    const oldest = timestamps[0] || now;
    const reset = oldest + windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - now) / 1000));
    localDevBuckets.set(key, timestamps);
    return {
      allowed: false,
      status: 429,
      limit,
      remaining: 0,
      reset,
      retryAfterSeconds,
      localFallbackUsed: true,
      error: 'Too many requests. Please try again later.',
    };
  }

  timestamps.push(now);
  localDevBuckets.set(key, timestamps);
  return {
    allowed: true,
    status: 200,
    limit,
    remaining: Math.max(0, limit - timestamps.length),
    reset: now + windowMs,
    localFallbackUsed: true,
  };
}

export function resetLocalRateLimitStore(): void {
  localDevBuckets.clear();
}

export async function checkRateLimit(config: RateLimitConfig): Promise<RateLimitResult> {
  const {
    endpoint,
    identifier,
    limit,
    window,
    windowMs,
    failureMode,
    limiterOverride,
    isProductionOverride,
  } = config;

  const isProd = isProductionEnvironment(isProductionOverride);

  if (limiterOverride || isRedisConfigured()) {
    try {
      const limiter = limiterOverride || getUpstashLimiter(endpoint, limit, window);
      const res = await limiter.limit(identifier);

      if (!res.success) {
        const retryAfterSeconds = Math.max(1, Math.ceil((res.reset - Date.now()) / 1000));
        return {
          allowed: false,
          status: 429,
          limit: res.limit,
          remaining: Math.max(0, res.remaining),
          reset: res.reset,
          retryAfterSeconds,
          error: 'Too many requests. Please try again later.',
        };
      }

      return {
        allowed: true,
        status: 200,
        limit: res.limit,
        remaining: Math.max(0, res.remaining),
        reset: res.reset,
      };
    } catch (err: any) {
      const safeErrMsg = err?.message ? String(err.message).slice(0, 120) : 'Redis error';
      console.warn(`[RateLimit] Distributed limiter error on ${endpoint}: ${safeErrMsg}`);

      if (failureMode === 'fail-closed') {
        return {
          allowed: false,
          status: 503,
          limit,
          remaining: 0,
          reset: Date.now() + 60_000,
          retryAfterSeconds: 60,
          degraded: true,
          error: 'Service temporarily unavailable. Please try again shortly.',
        };
      }

      return {
        allowed: true,
        status: 200,
        limit,
        remaining: limit,
        reset: Date.now() + windowMs,
        degraded: true,
      };
    }
  }

  // Redis is NOT configured
  if (isProd) {
    if (failureMode === 'fail-closed') {
      console.error(
        `[RateLimit] Upstash Redis is not configured in production for fail-closed endpoint: ${endpoint}`
      );
      return {
        allowed: false,
        status: 503,
        limit,
        remaining: 0,
        reset: Date.now() + 60_000,
        retryAfterSeconds: 60,
        degraded: true,
        error: 'Service temporarily unavailable. Please try again shortly.',
      };
    }

    console.warn(
      `[RateLimit] Upstash Redis is not configured in production; failing open for: ${endpoint}`
    );
    return {
      allowed: true,
      status: 200,
      limit,
      remaining: limit,
      reset: Date.now() + windowMs,
      degraded: true,
    };
  }

  // Local development / test fallback only
  return runLocalDevFallback(endpoint, identifier, limit, windowMs);
}

export function buildRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.reset / 1000)),
  };

  if (result.retryAfterSeconds !== undefined) {
    headers['Retry-After'] = String(result.retryAfterSeconds);
  }

  return headers;
}

export function createRateLimitErrorResponse(result: RateLimitResult): Response {
  return new Response(
    JSON.stringify({
      success: false,
      error:
        result.error ||
        (result.status === 503
          ? 'Service temporarily unavailable. Please try again shortly.'
          : 'Too many requests. Please try again later.'),
      code: result.status === 503 ? 'RATE_LIMITER_UNAVAILABLE' : 'RATE_LIMIT_EXCEEDED',
    }),
    {
      status: result.status,
      headers: {
        'Content-Type': 'application/json',
        ...buildRateLimitHeaders(result),
      },
    }
  );
}
