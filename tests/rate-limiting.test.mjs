import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractClientIp,
  checkRateLimit,
  buildRateLimitHeaders,
  createRateLimitErrorResponse,
  resetLocalRateLimitStore,
} from '../lib/security/rate-limit.ts';

function createMockLimiter(maxLimit, windowMs = 15 * 60 * 1000) {
  const counts = new Map();
  return {
    seenKeys: [],
    async limit(key) {
      this.seenKeys.push(key);
      const next = (counts.get(key) || 0) + 1;
      counts.set(key, next);
      const reset = Date.now() + windowMs;
      return {
        success: next <= maxLimit,
        limit: maxLimit,
        remaining: Math.max(0, maxLimit - next),
        reset,
      };
    },
  };
}

function createFailingLimiter() {
  return {
    async limit() {
      throw new Error('ECONNREFUSED Upstash Redis unreachable');
    },
  };
}

describe('Batch 3.1: Distributed Rate Limiting & Payment Verification Hardening', () => {
  beforeEach(() => {
    resetLocalRateLimitStore();
  });

  it('1. Enforces Redis-backed limit and returns HTTP 429 with Retry-After and X-RateLimit headers', async () => {
    const mockLimiter = createMockLimiter(5);

    for (let i = 0; i < 5; i++) {
      const res = await checkRateLimit({
        endpoint: 'admin_login',
        identifier: '203.0.113.10',
        limit: 5,
        window: '15 m',
        windowMs: 15 * 60 * 1000,
        failureMode: 'fail-closed',
        limiterOverride: mockLimiter,
        isProductionOverride: true,
      });
      assert.equal(res.allowed, true);
      assert.equal(res.status, 200);
    }

    // 6th request exceeds limit
    const blocked = await checkRateLimit({
      endpoint: 'admin_login',
      identifier: '203.0.113.10',
      limit: 5,
      window: '15 m',
      windowMs: 15 * 60 * 1000,
      failureMode: 'fail-closed',
      limiterOverride: mockLimiter,
      isProductionOverride: true,
    });

    assert.equal(blocked.allowed, false);
    assert.equal(blocked.status, 429);
    assert.ok(blocked.retryAfterSeconds && blocked.retryAfterSeconds >= 1);

    const headers = buildRateLimitHeaders(blocked);
    assert.equal(headers['X-RateLimit-Limit'], '5');
    assert.equal(headers['X-RateLimit-Remaining'], '0');
    assert.ok(headers['Retry-After']);
    assert.ok(headers['X-RateLimit-Reset']);

    const httpResp = createRateLimitErrorResponse(blocked);
    assert.equal(httpResp.status, 429);
    assert.ok(httpResp.headers.get('Retry-After'));
  });

  it('2. Enforces BOTH lookup limits together (20/IP and 8/IP+orderRef) with separate keys', async () => {
    const ipLimiter = createMockLimiter(20);
    const ipRefLimiter = createMockLimiter(8);

    // Exhaust 8 requests for IP + Order A
    for (let i = 0; i < 8; i++) {
      const r1 = await checkRateLimit({
        endpoint: 'orders_lookup_ip',
        identifier: '198.51.100.5',
        limit: 20,
        window: '15 m',
        windowMs: 15 * 60 * 1000,
        failureMode: 'fail-closed',
        limiterOverride: ipLimiter,
      });
      const r2 = await checkRateLimit({
        endpoint: 'orders_lookup_ip_ref',
        identifier: '198.51.100.5:LYV-ORDER-A',
        limit: 8,
        window: '15 m',
        windowMs: 15 * 60 * 1000,
        failureMode: 'fail-closed',
        limiterOverride: ipRefLimiter,
      });
      assert.equal(r1.allowed && r2.allowed, true);
    }

    // 9th request for Order A is blocked by ip+ref limit even though IP limit (9/20) still has quota
    const blockedA = await checkRateLimit({
      endpoint: 'orders_lookup_ip_ref',
      identifier: '198.51.100.5:LYV-ORDER-A',
      limit: 8,
      window: '15 m',
      windowMs: 15 * 60 * 1000,
      failureMode: 'fail-closed',
      limiterOverride: ipRefLimiter,
    });
    assert.equal(blockedA.allowed, false);
    assert.equal(blockedA.status, 429);
    // Error message must not reveal whether orderRef exists
    assert.equal(blockedA.error?.includes('LYV-ORDER-A'), false);

    // Order B from the same IP still succeeds until IP-wide limit (20) is reached
    const allowedB = await checkRateLimit({
      endpoint: 'orders_lookup_ip_ref',
      identifier: '198.51.100.5:LYV-ORDER-B',
      limit: 8,
      window: '15 m',
      windowMs: 15 * 60 * 1000,
      failureMode: 'fail-closed',
      limiterOverride: ipRefLimiter,
    });
    assert.equal(allowedB.allowed, true);
    assert.ok(ipRefLimiter.seenKeys.includes('198.51.100.5:LYV-ORDER-A'));
    assert.ok(ipRefLimiter.seenKeys.includes('198.51.100.5:LYV-ORDER-B'));
  });

  it('3. Fail-closed endpoints (lookup & admin login) return HTTP 503 on Redis outage', async () => {
    const failing = createFailingLimiter();

    for (const endpoint of ['orders_lookup_ip', 'admin_login']) {
      const res = await checkRateLimit({
        endpoint,
        identifier: '203.0.113.50',
        limit: 5,
        window: '15 m',
        windowMs: 15 * 60 * 1000,
        failureMode: 'fail-closed',
        limiterOverride: failing,
        isProductionOverride: true,
      });
      assert.equal(res.allowed, false);
      assert.equal(res.status, 503);
      assert.equal(createRateLimitErrorResponse(res).status, 503);
    }
  });

  it('4. Fail-open endpoints (orders/create & payments/verify) allow requests on Redis outage', async () => {
    const failing = createFailingLimiter();

    for (const endpoint of ['orders_create', 'payments_verify']) {
      const res = await checkRateLimit({
        endpoint,
        identifier: '203.0.113.50',
        limit: 6,
        window: '10 m',
        windowMs: 10 * 60 * 1000,
        failureMode: 'fail-open',
        limiterOverride: failing,
        isProductionOverride: true,
      });
      assert.equal(res.allowed, true);
      assert.equal(res.degraded, true);
    }
  });

  it('5. Never silently uses in-memory fallback in production; permits it only in local dev', async () => {
    const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    try {
      // Production mode without Redis -> fail-closed returns 503, never localFallbackUsed
      const prodRes = await checkRateLimit({
        endpoint: 'admin_login',
        identifier: '198.51.100.22',
        limit: 5,
        window: '15 m',
        windowMs: 15 * 60 * 1000,
        failureMode: 'fail-closed',
        isProductionOverride: true,
      });
      assert.equal(prodRes.allowed, false);
      assert.equal(prodRes.status, 503);
      assert.notEqual(prodRes.localFallbackUsed, true);

      // Local dev mode without Redis -> uses clearly identified localFallbackUsed
      const devRes = await checkRateLimit({
        endpoint: 'admin_login',
        identifier: '198.51.100.22',
        limit: 2,
        window: '15 m',
        windowMs: 15 * 60 * 1000,
        failureMode: 'fail-closed',
        isProductionOverride: false,
      });
      assert.equal(devRes.allowed, true);
      assert.equal(devRes.localFallbackUsed, true);
    } finally {
      if (prevUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevUrl;
      if (prevToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
    }
  });

  it('6. Trusted IP extraction enforces x-real-ip > x-vercel-forwarded-for > cf-connecting-ip > rightmost x-forwarded-for', () => {
    const reqWithRealIp = new Request('https://lyven.vercel.app/api/admin/login', {
      headers: {
        'x-forwarded-for': '1.2.3.4, 10.0.0.1',
        'cf-connecting-ip': '5.5.5.5',
        'x-vercel-forwarded-for': '198.51.100.10',
        'x-real-ip': '203.0.113.99',
      },
    });
    assert.equal(extractClientIp(reqWithRealIp), '203.0.113.99');

    // Spoofed cf-connecting-ip must NOT override valid x-vercel-forwarded-for
    const reqWithVercelForwarded = new Request('https://lyven.vercel.app/api/orders/lookup', {
      headers: {
        'cf-connecting-ip': '6.6.6.6',
        'x-vercel-forwarded-for': '198.51.100.10',
        'x-forwarded-for': '9.9.9.9, 198.51.100.77',
      },
    });
    assert.equal(extractClientIp(reqWithVercelForwarded), '198.51.100.10');

    // cf-connecting-ip is used when x-real-ip and x-vercel-forwarded-for are absent
    const reqWithCf = new Request('https://lyven.vercel.app/api/orders/lookup', {
      headers: {
        'cf-connecting-ip': '203.0.113.44',
        'x-forwarded-for': '9.9.9.9, 198.51.100.77',
      },
    });
    assert.equal(extractClientIp(reqWithCf), '203.0.113.44');

    // When only x-forwarded-for is present, uses rightmost entry (not spoofed leftmost)
    const reqXffOnly = new Request('https://lyven.vercel.app/api/orders/create', {
      headers: {
        'x-forwarded-for': '9.9.9.9, 198.51.100.77',
      },
    });
    assert.equal(extractClientIp(reqXffOnly), '198.51.100.77');
  });

  it('7. Razorpay webhook route remains exempt from rate limiting', () => {
    const webhookSrc = fs.readFileSync(path.resolve('app/api/payments/webhook/route.ts'), 'utf8');
    assert.equal(webhookSrc.includes('checkRateLimit'), false);
    assert.equal(webhookSrc.includes('rate-limit'), false);
  });

  it('8. Invalid Razorpay signature in /api/payments/verify cannot mark a legitimate order FAILED', () => {
    const verifySrc = fs.readFileSync(path.resolve('app/api/payments/verify/route.ts'), 'utf8');
    assert.equal(verifySrc.includes("paymentStatus: 'FAILED'"), false);
    assert.equal(verifySrc.includes('signatureSafeEqual'), true);
    assert.equal(verifySrc.includes('transitionOrderToPaid'), true);
  });
});
