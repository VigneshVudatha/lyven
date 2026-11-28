import type { NextConfig } from 'next';

function getSupabaseOrigins(): { http: string; ws: string } {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:') {
        return {
          http: parsed.origin,
          ws: `wss://${parsed.host}`,
        };
      }
    } catch {
      // Fall back to wildcard *.supabase.co when env URL is absent or invalid
    }
  }
  return {
    http: 'https://*.supabase.co',
    ws: 'wss://*.supabase.co',
  };
}

export function buildContentSecurityPolicy(isProduction: boolean): string {
  const supabase = getSupabaseOrigins();
  const supabaseHttp =
    supabase.http === 'https://*.supabase.co'
      ? 'https://*.supabase.co'
      : `${supabase.http} https://*.supabase.co`;
  const supabaseWs =
    supabase.ws === 'wss://*.supabase.co'
      ? 'wss://*.supabase.co'
      : `${supabase.ws} wss://*.supabase.co`;

  const scriptSrc = isProduction
    ? "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src 'self' data: blob: ${supabaseHttp} https://*.razorpay.com`,
    `connect-src 'self' ${supabaseHttp} ${supabaseWs} https://api.razorpay.com https://lumberjack.razorpay.com https://checkout.razorpay.com`,
    "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
  ];

  if (isProduction) {
    directives.push('upgrade-insecure-requests');
  }

  return directives.join('; ');
}

export function buildSecurityHeaders(isProduction: boolean) {
  const headers: Array<{ key: string; value: string }> = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
    },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    {
      key: 'Content-Security-Policy-Report-Only',
      value: buildContentSecurityPolicy(isProduction),
    },
  ];

  if (isProduction) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains',
    });
  }

  return headers;
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
  async headers() {
    const isProduction = process.env.NODE_ENV === 'production';
    return [
      {
        source: '/(.*)',
        headers: buildSecurityHeaders(isProduction),
      },
    ];
  },
};

export default nextConfig;
