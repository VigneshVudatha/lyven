import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import nextConfig, {
  buildContentSecurityPolicy,
  buildSecurityHeaders,
} from '../next.config.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function getHeaderMap(headers) {
  return Object.fromEntries(headers.map((h) => [h.key, h.value]));
}

test('next.config.ts configures security headers on /(.*) for all routes', async () => {
  assert.equal(typeof nextConfig.headers, 'function');
  const rules = await nextConfig.headers();
  assert.equal(rules.length, 1);
  assert.equal(rules[0].source, '/(.*)');

  const map = getHeaderMap(rules[0].headers);
  assert.equal(map['X-Content-Type-Options'], 'nosniff');
  assert.equal(map['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(map['X-Frame-Options'], 'DENY');
  assert.equal(
    map['Permissions-Policy'],
    'camera=(), microphone=(), geolocation=(), browsing-topics=()'
  );
  assert.equal(map['Cross-Origin-Opener-Policy'], 'same-origin-allow-popups');
});

test('HSTS is emitted only in production and omitted in local development', () => {
  const prodHeaders = getHeaderMap(buildSecurityHeaders(true));
  assert.equal(
    prodHeaders['Strict-Transport-Security'],
    'max-age=31536000; includeSubDomains'
  );

  const devHeaders = getHeaderMap(buildSecurityHeaders(false));
  assert.equal(devHeaders['Strict-Transport-Security'], undefined);
});

test('CSP is configured strictly as Content-Security-Policy-Report-Only (not enforced)', () => {
  const prodHeaders = getHeaderMap(buildSecurityHeaders(true));
  assert.ok(prodHeaders['Content-Security-Policy-Report-Only']);
  assert.equal(prodHeaders['Content-Security-Policy'], undefined);
});

test('Production CSP contains required directives, Razorpay/Supabase origins, and no unsafe-eval', () => {
  const csp = buildContentSecurityPolicy(true);

  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /upgrade-insecure-requests/);

  // No unsafe-eval in production
  assert.doesNotMatch(csp, /unsafe-eval/);

  // Razorpay origins
  assert.match(csp, /script-src[^;]*https:\/\/checkout\.razorpay\.com/);
  assert.match(csp, /img-src[^;]*https:\/\/\*\.razorpay\.com/);
  assert.match(csp, /connect-src[^;]*https:\/\/api\.razorpay\.com/);
  assert.match(csp, /connect-src[^;]*https:\/\/lumberjack\.razorpay\.com/);
  assert.match(csp, /connect-src[^;]*https:\/\/checkout\.razorpay\.com/);
  assert.match(csp, /frame-src[^;]*https:\/\/api\.razorpay\.com/);
  assert.match(csp, /frame-src[^;]*https:\/\/checkout\.razorpay\.com/);

  // Supabase + preview origins
  assert.match(csp, /img-src[^;]*data:/);
  assert.match(csp, /img-src[^;]*blob:/);
  assert.match(csp, /img-src[^;]*https:\/\/\*\.supabase\.co/);
  assert.match(csp, /connect-src[^;]*https:\/\/\*\.supabase\.co/);
  assert.match(csp, /connect-src[^;]*wss:\/\/\*\.supabase\.co/);
});

test('package-lock.json locks follow-redirects to patched >= 1.16.3', () => {
  const lockRaw = fs.readFileSync(path.join(rootDir, 'package-lock.json'), 'utf8');
  const lock = JSON.parse(lockRaw);
  const pkg = lock.packages?.['node_modules/follow-redirects'];
  assert.ok(pkg, 'follow-redirects entry must exist in package-lock.json');

  const parts = String(pkg.version).split('.').map((n) => parseInt(n, 10));
  const isPatched =
    parts[0] > 1 ||
    (parts[0] === 1 && parts[1] > 16) ||
    (parts[0] === 1 && parts[1] === 16 && parts[2] >= 3);
  assert.equal(isPatched, true, `Expected follow-redirects >= 1.16.3, got ${pkg.version}`);
});
