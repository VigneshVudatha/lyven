import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import { getAllOrders, getAdminAuditLogs } from '@/lib/db/repository';
import { computeDashboardAnalytics, type DatePreset } from '@/lib/admin/portal-utils';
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
    const presetParam = (searchParams.get('preset') || '30d') as DatePreset;
    const validPresets: DatePreset[] = ['today', '7d', '30d', '90d', 'all', 'custom'];
    const preset: DatePreset = validPresets.includes(presetParam) ? presetParam : '30d';
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;

    const [orders, activity] = await Promise.all([
      getAllOrders(),
      getAdminAuditLogs({ page: 1, limit: 8 }),
    ]);

    const analytics = computeDashboardAnalytics(orders, preset, from, to);

    return NextResponse.json({
      success: true,
      data: {
        ...analytics,
        latestActivity: activity.items,
        preset,
      },
    });
  } catch (err: unknown) {
    console.error('[Admin Analytics GET] Error:', err);
    return NextResponse.json(
      { success: false, error: 'Failed to load dashboard analytics' },
      { status: 500 }
    );
  }
}
