import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrdersByUserId } from '@/lib/db/repository';
import {
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to view your order history' },
        { status: 401 }
      );
    }

    const rateLimitResult = await checkRateLimit({
      endpoint: 'orders_my_orders',
      identifier: user.id,
      limit: 30,
      window: '1 m',
      windowMs: 60 * 1000,
      failureMode: 'fail-open',
    });

    if (!rateLimitResult.allowed) {
      return createRateLimitErrorResponse(rateLimitResult);
    }

    const limitParam = req.nextUrl.searchParams.get('limit');
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : 50;
    const safeLimit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(1, parsedLimit), 50)
      : 50;

    const orders = await getOrdersByUserId(user.id, safeLimit);

    return NextResponse.json({
      success: true,
      data: orders,
    });
  } catch (err: any) {
    console.error('[My Orders API] Unexpected error:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Failed to retrieve order history' },
      { status: 500 }
    );
  }
}
