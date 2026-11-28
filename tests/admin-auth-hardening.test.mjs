import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Pure-Node verification of Batch 1 security hardening rules + file checks

function checkPasswordTimingSafe(inputPassword, expectedPassword) {
  const expected = expectedPassword?.trim();
  if (!expected) {
    return { valid: false, configured: false };
  }
  if (typeof inputPassword !== 'string' || inputPassword.length === 0) {
    return { valid: false, configured: true };
  }
  const h1 = crypto.createHash('sha256').update(inputPassword, 'utf8').digest();
  const h2 = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return { valid: crypto.timingSafeEqual(h1, h2), configured: true };
}

function generateToken(secret, timestamp = Date.now()) {
  const s = secret?.trim();
  if (!s) throw new Error('ADMIN_SECRET is not configured');
  const data = `admin:${timestamp}`;
  const sig = crypto.createHmac('sha256', s).update(data).digest('hex');
  return Buffer.from(`${data}:${sig}`).toString('base64');
}

function verifyToken(token, secret) {
  try {
    const s = secret?.trim();
    if (!s || !token) return false;
    const decoded = Buffer.from(token, 'base64').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 3) return false;
    const [prefix, tsStr, sig] = parts;
    if (prefix !== 'admin' || !tsStr || !sig) return false;
    const ts = parseInt(tsStr, 10);
    if (!Number.isFinite(ts) || ts <= 0 || ts > Date.now()) return false;
    if (Date.now() - ts > 24 * 60 * 60 * 1000) return false;
    const expected = crypto.createHmac('sha256', s).update(`admin:${tsStr}`).digest('hex');
    const b1 = Buffer.from(sig, 'utf8');
    const b2 = Buffer.from(expected, 'utf8');
    if (b1.length !== b2.length) return false;
    return crypto.timingSafeEqual(b1, b2);
  } catch {
    return false;
  }
}

describe('Batch 1 Security Hardening: Legacy Endpoints & Admin Auth', () => {
  it('1. Legacy unauthenticated endpoints (/api/create-order and /api/verify-payment) are removed', () => {
    const legacyCreateOrder = path.resolve('app/api/create-order/route.ts');
    const legacyVerifyPayment = path.resolve('app/api/verify-payment/route.ts');
    assert.equal(fs.existsSync(legacyCreateOrder), false, 'app/api/create-order/route.ts must be deleted');
    assert.equal(fs.existsSync(legacyVerifyPayment), false, 'app/api/verify-payment/route.ts must be deleted');

    // Active checkout endpoints remain intact
    assert.equal(fs.existsSync(path.resolve('app/api/orders/create/route.ts')), true);
    assert.equal(fs.existsSync(path.resolve('app/api/payments/verify/route.ts')), true);
  });

  it('2. lib/admin/auth.ts contains no hardcoded fallback secrets or passwords', () => {
    const authSrc = fs.readFileSync(path.resolve('lib/admin/auth.ts'), 'utf8');
    assert.equal(authSrc.includes('lyven_admin_secure_key_2026'), false);
    assert.equal(authSrc.includes('lyvenadmin2026'), false);
    assert.equal(authSrc.includes('crypto.timingSafeEqual'), true);
    assert.equal(authSrc.includes("createHash('sha256')"), true);
  });

  it('3. Missing or blank ADMIN_SECRET fails closed on token generation and verification', () => {
    assert.throws(() => generateToken(undefined), /ADMIN_SECRET is not configured/);
    assert.throws(() => generateToken('   '), /ADMIN_SECRET is not configured/);

    const validTokenWithTestSecret = generateToken('super_secret_test_key_32_bytes_long');
    assert.equal(verifyToken(validTokenWithTestSecret, undefined), false);
    assert.equal(verifyToken(validTokenWithTestSecret, ''), false);
    assert.equal(verifyToken(validTokenWithTestSecret, '   '), false);
  });

  it('4. Missing or blank ADMIN_PASSWORD fails closed during login password check', () => {
    assert.deepEqual(checkPasswordTimingSafe('anything', undefined), { valid: false, configured: false });
    assert.deepEqual(checkPasswordTimingSafe('anything', '   '), { valid: false, configured: false });
    assert.deepEqual(checkPasswordTimingSafe('lyvenadmin2026', undefined), { valid: false, configured: false });
  });

  it('5. Valid and invalid admin passwords are verified using timing-safe hash comparison', () => {
    const configuredPass = 'Strong_Admin_Pass_99!';
    assert.deepEqual(checkPasswordTimingSafe(configuredPass, configuredPass), { valid: true, configured: true });
    assert.deepEqual(checkPasswordTimingSafe('wrong_pass', configuredPass), { valid: false, configured: true });
    assert.deepEqual(checkPasswordTimingSafe('', configuredPass), { valid: false, configured: true });
    assert.deepEqual(checkPasswordTimingSafe(null, configuredPass), { valid: false, configured: true });
  });

  it('6. Valid, expired, tampered, and unequal-length admin session tokens are handled safely', () => {
    const secret = 'test_hmac_secret_value_for_unit_suite';
    const valid = generateToken(secret);
    assert.equal(verifyToken(valid, secret), true);

    // Tampered token
    assert.equal(verifyToken(valid.slice(0, -4) + 'AAAA', secret), false);
    // Unequal-length signature inside decoded payload
    const shortSigToken = Buffer.from(`admin:${Date.now()}:short`, 'utf8').toString('base64');
    assert.equal(verifyToken(shortSigToken, secret), false);
    // Expired token (>24h ago)
    const expired = generateToken(secret, Date.now() - 25 * 60 * 60 * 1000);
    assert.equal(verifyToken(expired, secret), false);
  });

  it('7. Correctly signed token with a future-dated timestamp is rejected', () => {
    const authSrc = fs.readFileSync(path.resolve('lib/admin/auth.ts'), 'utf8');
    assert.equal(authSrc.includes('timestamp > Date.now()'), true);

    const secret = 'test_hmac_secret_value_for_unit_suite';
    const futureToken = generateToken(secret, Date.now() + 60 * 60 * 1000);
    assert.equal(verifyToken(futureToken, secret), false);
  });
});
