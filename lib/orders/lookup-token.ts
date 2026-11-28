import crypto from 'crypto';

export const LOOKUP_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_LOOKUP_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours sanity cap

/**
 * Derive a domain-separated HMAC key from ORDER_LOOKUP_SECRET or ADMIN_SECRET.
 * Never falls back to hardcoded defaults; returns null if unconfigured.
 */
function getDerivedLookupKey(): Buffer | null {
  const baseSecret =
    process.env.ORDER_LOOKUP_SECRET?.trim() ||
    process.env.ADMIN_SECRET?.trim() ||
    '';

  if (!baseSecret) {
    return null;
  }

  return crypto
    .createHmac('sha256', baseSecret)
    .update('lyven:order-lookup-key:v1', 'utf8')
    .digest();
}

/**
 * Generate a short-lived, URL-safe HMAC-SHA256 token scoped to a specific orderRef.
 * Throws if no server-side signing secret is configured.
 */
export function generateOrderLookupToken(
  orderRef: string,
  ttlMs: number = LOOKUP_TOKEN_TTL_MS
): string {
  const key = getDerivedLookupKey();
  if (!key) {
    throw new Error('ORDER_LOOKUP_SECRET / ADMIN_SECRET is not configured');
  }

  const normalizedRef = orderRef.trim().toUpperCase();
  if (!normalizedRef) {
    throw new Error('Order reference is required to generate lookup token');
  }

  const expiresAt = Date.now() + ttlMs;
  const payload = `lookup:${normalizedRef}:${expiresAt}`;
  const signature = crypto.createHmac('sha256', key).update(payload, 'utf8').digest('hex');

  return Buffer.from(`${payload}:${signature}`, 'utf8').toString('base64url');
}

/**
 * Verify a signed order lookup token against the requested orderRef.
 * Fails closed on missing secret, malformed token, expiry, or ref mismatch.
 */
export function verifyOrderLookupToken(token: string, expectedOrderRef: string): boolean {
  try {
    const key = getDerivedLookupKey();
    if (!key || !token || !expectedOrderRef) {
      return false;
    }

    const normalizedExpectedRef = expectedOrderRef.trim().toUpperCase();
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 4) {
      return false;
    }

    const [prefix, tokenRef, expiresAtStr, signature] = parts;
    if (prefix !== 'lookup' || !tokenRef || !expiresAtStr || !signature) {
      return false;
    }

    if (tokenRef !== normalizedExpectedRef) {
      return false;
    }

    const expiresAt = parseInt(expiresAtStr, 10);
    const now = Date.now();
    if (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt - now > MAX_LOOKUP_TTL_MS) {
      return false;
    }

    const expectedSignature = crypto
      .createHmac('sha256', key)
      .update(`lookup:${tokenRef}:${expiresAtStr}`, 'utf8')
      .digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expectedBuf = Buffer.from(expectedSignature, 'utf8');
    if (sigBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(sigBuf, expectedBuf);
  } catch {
    return false;
  }
}

/**
 * Timing-safe verification of the last 4 digits of a customer's mobile number.
 */
export function verifyMobileLast4(inputLast4: string, storedMobile: string): boolean {
  const cleanInput = inputLast4.trim();
  if (!/^\d{4}$/.test(cleanInput)) {
    return false;
  }

  const digitsOnly = (storedMobile || '').replace(/\D/g, '');
  if (digitsOnly.length < 4) {
    return false;
  }

  const expectedLast4 = digitsOnly.slice(-4);
  const inputBuf = Buffer.from(cleanInput, 'utf8');
  const expectedBuf = Buffer.from(expectedLast4, 'utf8');

  if (inputBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(inputBuf, expectedBuf);
}
