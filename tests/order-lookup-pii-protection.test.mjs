import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Pure-Node test harness mirroring lib/orders/lookup-token.ts & app/api/orders/lookup/route.ts
const MAX_LOOKUP_TTL_MS = 24 * 60 * 60 * 1000;
const GENERIC_VERIFICATION_ERROR =
  'Order could not be verified. Please check your order reference and verification details.';

function getDerivedKey(baseSecret) {
  const s = baseSecret?.trim() || '';
  if (!s) return null;
  return crypto.createHmac('sha256', s).update('lyven:order-lookup-key:v1', 'utf8').digest();
}

function generateLookupToken(orderRef, baseSecret, ttlMs = 2 * 60 * 60 * 1000) {
  const key = getDerivedKey(baseSecret);
  if (!key) throw new Error('ORDER_LOOKUP_SECRET / ADMIN_SECRET is not configured');
  const normRef = orderRef.trim().toUpperCase();
  const expiresAt = Date.now() + ttlMs;
  const payload = `lookup:${normRef}:${expiresAt}`;
  const sig = crypto.createHmac('sha256', key).update(payload, 'utf8').digest('hex');
  return Buffer.from(`${payload}:${sig}`, 'utf8').toString('base64url');
}

function verifyLookupToken(token, expectedRef, baseSecret) {
  try {
    const key = getDerivedKey(baseSecret);
    if (!key || !token || !expectedRef) return false;
    const normExpected = expectedRef.trim().toUpperCase();
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 4) return false;
    const [prefix, tokenRef, expStr, sig] = parts;
    if (prefix !== 'lookup' || !tokenRef || !expStr || !sig) return false;
    if (tokenRef !== normExpected) return false;
    const exp = parseInt(expStr, 10);
    const now = Date.now();
    if (!Number.isFinite(exp) || exp <= now || exp - now > MAX_LOOKUP_TTL_MS) return false;
    const expectedSig = crypto.createHmac('sha256', key).update(`lookup:${tokenRef}:${expStr}`, 'utf8').digest('hex');
    const b1 = Buffer.from(sig, 'utf8');
    const b2 = Buffer.from(expectedSig, 'utf8');
    if (b1.length !== b2.length) return false;
    return crypto.timingSafeEqual(b1, b2);
  } catch {
    return false;
  }
}

function verifyMobileLast4(inputLast4, storedMobile) {
  const clean = (inputLast4 || '').trim();
  if (!/^\d{4}$/.test(clean)) return false;
  const digits = (storedMobile || '').replace(/\D/g, '');
  if (digits.length < 4) return false;
  const expected = digits.slice(-4);
  return crypto.timingSafeEqual(Buffer.from(clean, 'utf8'), Buffer.from(expected, 'utf8'));
}

function simulateLookupHandler({ ref, token, mobileLast4 }, orderStore, secret) {
  const cleanRef = (ref || '').trim();
  if (!cleanRef || !/^[A-Za-z0-9_-]{4,64}$/.test(cleanRef)) {
    return { status: 400, body: { success: false, error: 'A valid order reference is required' } };
  }
  if (!token && !mobileLast4) {
    return {
      status: 401,
      body: {
        success: false,
        error: 'Verification required. Please provide the last 4 digits of your registered mobile number.',
        code: 'VERIFICATION_REQUIRED',
      },
    };
  }
  if (!token && mobileLast4 && !/^\d{4}$/.test(mobileLast4.trim())) {
    return { status: 400, body: { success: false, error: 'Please enter a valid 4-digit mobile number' } };
  }

  const order = orderStore.get(cleanRef.toUpperCase());
  if (!order) {
    return { status: 403, body: { success: false, error: GENERIC_VERIFICATION_ERROR } };
  }

  const tokenOk = token ? verifyLookupToken(token, order.orderRef, secret) : false;
  const mobileOk = mobileLast4 ? verifyMobileLast4(mobileLast4, order.customer.mobile) : false;

  if (!tokenOk && !mobileOk) {
    return { status: 403, body: { success: false, error: GENERIC_VERIFICATION_ERROR } };
  }

  return {
    status: 200,
    body: {
      success: true,
      data: {
        orderRef: order.orderRef,
        customer: order.customer,
      },
    },
  };
}

describe('Batch 2 Security Remediation: Order Lookup PII Protection', () => {
  const SECRET = 'batch2_test_server_secret_at_least_32_chars';
  const mockStore = new Map([
    [
      'LYV-20261128-ABC12',
      {
        orderRef: 'LYV-20261128-ABC12',
        customer: {
          fullName: 'Aarav Mehta',
          mobile: '9876543210',
          houseFlat: 'Flat 402, Skyline Towers',
          streetLocality: 'Indiranagar 12th Main',
          city: 'Bengaluru',
          state: 'Karnataka',
          pinCode: '560038',
        },
      },
    ],
  ]);

  it('1. Order reference alone cannot retrieve PII (missing verification rejected with 401)', () => {
    const res = simulateLookupHandler({ ref: 'LYV-20261128-ABC12' }, mockStore, SECRET);
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
    assert.equal(res.body.data, undefined);
  });

  it('2. Valid signed token retrieves authorized order details', () => {
    const token = generateLookupToken('LYV-20261128-ABC12', SECRET);
    const res = simulateLookupHandler({ ref: 'LYV-20261128-ABC12', token }, mockStore, SECRET);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.customer.fullName, 'Aarav Mehta');
  });

  it('3. Expired token is rejected with generic 403 error', () => {
    const expiredToken = generateLookupToken('LYV-20261128-ABC12', SECRET, -1000);
    const res = simulateLookupHandler({ ref: 'LYV-20261128-ABC12', token: expiredToken }, mockStore, SECRET);
    assert.equal(res.status, 403);
    assert.equal(res.body.error, GENERIC_VERIFICATION_ERROR);
  });

  it('4. Tampered token, cross-order token, and missing-secret verification are rejected', () => {
    const token = generateLookupToken('LYV-20261128-ABC12', SECRET);
    const tampered = token.slice(0, -4) + 'zzzz';
    assert.equal(simulateLookupHandler({ ref: 'LYV-20261128-ABC12', token: tampered }, mockStore, SECRET).status, 403);

    // Token minted for a different orderRef cannot be reused
    const otherToken = generateLookupToken('LYV-20261128-OTHER', SECRET);
    assert.equal(simulateLookupHandler({ ref: 'LYV-20261128-ABC12', token: otherToken }, mockStore, SECRET).status, 403);

    // Missing server secret fails closed
    assert.equal(verifyLookupToken(token, 'LYV-20261128-ABC12', undefined), false);
    assert.equal(verifyLookupToken(token, 'LYV-20261128-ABC12', '   '), false);
  });

  it('5. Incorrect mobile last four digits are rejected with generic error (no order enumeration)', () => {
    const wrongMobileRes = simulateLookupHandler({ ref: 'LYV-20261128-ABC12', mobileLast4: '9999' }, mockStore, SECRET);
    const nonExistentRes = simulateLookupHandler({ ref: 'LYV-20261128-NOPE0', mobileLast4: '9999' }, mockStore, SECRET);

    assert.equal(wrongMobileRes.status, 403);
    assert.equal(nonExistentRes.status, 403);
    assert.equal(wrongMobileRes.body.error, nonExistentRes.body.error);
  });

  it('6. Correct mobile last four digits permit authorized tracking', () => {
    const res = simulateLookupHandler({ ref: 'LYV-20261128-ABC12', mobileLast4: '3210' }, mockStore, SECRET);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.customer.houseFlat, 'Flat 402, Skyline Towers');
  });

  it('7. Invalid mobileLast4 format is rejected with 400', () => {
    const res = simulateLookupHandler({ ref: 'LYV-20261128-ABC12', mobileLast4: '12ab' }, mockStore, SECRET);
    assert.equal(res.status, 400);
  });

  it('8. Lookup API uses POST only (no GET handler) and no lookup token appears in generated URLs', () => {
    const lookupSrc = fs.readFileSync(path.resolve('app/api/orders/lookup/route.ts'), 'utf8');
    const createSrc = fs.readFileSync(path.resolve('app/api/orders/create/route.ts'), 'utf8');
    const checkoutSrc = fs.readFileSync(path.resolve('app/checkout/page.tsx'), 'utf8');
    const confirmSrc = fs.readFileSync(path.resolve('app/order-confirmation/page.tsx'), 'utf8');
    const trackSrc = fs.readFileSync(path.resolve('app/track/page.tsx'), 'utf8');

    // POST-only lookup API, no GET fallback
    assert.equal(lookupSrc.includes('export async function POST'), true);
    assert.equal(lookupSrc.includes('export async function GET'), false);
    assert.equal(lookupSrc.includes('verifyOrderLookupToken'), true);
    assert.equal(lookupSrc.includes('verifyMobileLast4'), true);

    // Server still issues lookupToken on order creation
    assert.equal(createSrc.includes('generateOrderLookupToken'), true);

    // Tokens stored in sessionStorage, NEVER appended to URLs
    assert.equal(checkoutSrc.includes('lyven_lookup_token:'), true);
    assert.equal(checkoutSrc.includes('&token='), false);
    assert.equal(confirmSrc.includes('lyven_lookup_token:'), true);
    assert.equal(confirmSrc.includes("method: 'POST'"), true);
    assert.equal(confirmSrc.includes('&token='), false);
    assert.equal(confirmSrc.includes("searchParams.get('token')"), false);
    assert.equal(trackSrc.includes('lyven_lookup_token:'), true);
    assert.equal(trackSrc.includes("method: 'POST'"), true);
    assert.equal(trackSrc.includes("searchParams.get('token')"), false);
    assert.equal(trackSrc.includes('mobileLast4'), true);
  });
});
