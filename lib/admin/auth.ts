import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';

const COOKIE_NAME = 'lyven_admin_token';

/**
 * Retrieve the server-only HMAC signing secret for admin tokens.
 * Returns null when missing or blank so callers fail closed.
 */
export function getAdminSecret(): string | null {
  const secret = process.env.ADMIN_SECRET?.trim();
  return secret && secret.length > 0 ? secret : null;
}

/**
 * Retrieve the configured admin login password.
 * Returns null when missing or blank so login fails closed.
 */
export function getAdminPassword(): string | null {
  const password = process.env.ADMIN_PASSWORD?.trim();
  return password && password.length > 0 ? password : null;
}

/**
 * Timing-safe password verification using equal-length SHA-256 digests.
 * Fails closed when ADMIN_PASSWORD is not configured.
 */
export function verifyAdminPassword(inputPassword: unknown): { valid: boolean; configured: boolean } {
  const expectedPassword = getAdminPassword();
  if (!expectedPassword) {
    return { valid: false, configured: false };
  }

  if (typeof inputPassword !== 'string' || inputPassword.length === 0) {
    return { valid: false, configured: true };
  }

  const inputHash = crypto.createHash('sha256').update(inputPassword, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expectedPassword, 'utf8').digest();

  return {
    valid: crypto.timingSafeEqual(inputHash, expectedHash),
    configured: true,
  };
}

/**
 * Generate a signed session token for the admin.
 * Throws if ADMIN_SECRET is missing or blank.
 */
export function generateAdminToken(): string {
  const secret = getAdminSecret();
  if (!secret) {
    throw new Error('ADMIN_SECRET is not configured');
  }

  const timestamp = Date.now();
  const data = `admin:${timestamp}`;
  const signature = crypto.createHmac('sha256', secret).update(data).digest('hex');
  return Buffer.from(`${data}:${signature}`).toString('base64');
}

/**
 * Verify if the given token is valid and not expired (24h validity).
 * Fails closed if ADMIN_SECRET is missing or blank.
 */
export function verifyAdminToken(token: string): boolean {
  try {
    const secret = getAdminSecret();
    if (!secret || !token) {
      return false;
    }

    const decoded = Buffer.from(token, 'base64').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 3) {
      return false;
    }

    const [prefix, timestampStr, signature] = parts;
    if (prefix !== 'admin' || !timestampStr || !signature) {
      return false;
    }

    const timestamp = parseInt(timestampStr, 10);
    if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > Date.now()) {
      return false;
    }

    // 24-hour expiration window
    if (Date.now() - timestamp > 24 * 60 * 60 * 1000) {
      return false;
    }

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(`admin:${timestampStr}`)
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
 * Check if the current request is from an authenticated admin (Server Components & API Routes)
 */
export async function isAuthenticatedAdmin(req?: NextRequest): Promise<boolean> {
  let token: string | undefined;

  if (req) {
    token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      const authHeader = req.headers.get('authorization');
      if (authHeader?.startsWith('Bearer ')) {
        token = authHeader.substring(7);
      }
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(COOKIE_NAME)?.value;
  }

  if (!token) return false;
  return verifyAdminToken(token);
}

export { COOKIE_NAME };
