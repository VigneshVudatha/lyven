import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import { getAdminAuditLogs } from '@/lib/db/repository';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';

export async function GET(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rl = await checkRateLimit({
    endpoint: 'admin_api',
    identifier: extractClientIp(req),
    limit: 120,
    window: '1 m',
    windowMs: 60 * 1000,
    failureMode: 'fail-open',
  });
  if (!rl.allowed) return createRateLimitErrorResponse(rl);

  try {
    const { searchParams } = new URL(req.url);
    const actionType = searchParams.get('actionType') || 'ALL';
    const entityType = searchParams.get('entityType') || 'ALL';
    const search = searchParams.get('search') || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '25', 10) || 25));

    const data = await getAdminAuditLogs({ actionType, entityType, search, page, limit });
    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    console.error('[Admin Activity GET] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to load activity logs' }, { status: 500 });
  }
}
