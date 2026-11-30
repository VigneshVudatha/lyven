import { NextRequest, NextResponse } from 'next/server';
import {
  generateAdminToken,
  getAdminSecret,
  verifyAdminPassword,
  COOKIE_NAME,
} from '@/lib/admin/auth';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';
import { recordAdminAuditLog } from '@/lib/db/repository';

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const rateLimitResult = await checkRateLimit({
      endpoint: 'admin_login',
      identifier: clientIp,
      limit: 5,
      window: '15 m',
      windowMs: 15 * 60 * 1000,
      failureMode: 'fail-closed',
    });

    if (!rateLimitResult.allowed) {
      return createRateLimitErrorResponse(rateLimitResult);
    }

    const body = await req.json().catch(() => ({}));
    const password = body?.password;

    if (!getAdminSecret()) {
      console.error('[Admin Auth] Configuration error: ADMIN_SECRET is not configured');
      return NextResponse.json(
        { success: false, error: 'Admin authentication is not configured' },
        { status: 500 }
      );
    }

    const { valid, configured } = verifyAdminPassword(password);
    if (!configured) {
      console.error('[Admin Auth] Configuration error: ADMIN_PASSWORD is not configured');
      return NextResponse.json(
        { success: false, error: 'Admin authentication is not configured' },
        { status: 500 }
      );
    }

    if (!valid) {
      return NextResponse.json(
        { success: false, error: 'Invalid administrator credentials' },
        { status: 401 }
      );
    }

    const token = generateAdminToken();
    await recordAdminAuditLog({
      actionType: 'ADMIN_LOGIN',
      entityType: 'SESSION',
      adminId: 'admin',
      metadata: { ip: clientIp },
    });
    const response = NextResponse.json({
      success: true,
      message: 'Admin authentication successful',
    });

    response.cookies.set({
      name: COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24, // 24 hours
    });

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Login service failed' },
      { status: 500 }
    );
  }
}
