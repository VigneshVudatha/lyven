import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import { getAllOrders } from '@/lib/db/repository';
import { computeCustomerDirectory, buildCsv } from '@/lib/admin/portal-utils';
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
    const search = searchParams.get('search') || '';
    const repeatOnly = searchParams.get('repeatOnly') === 'true';
    const dateFrom = searchParams.get('dateFrom') || undefined;
    const dateTo = searchParams.get('dateTo') || undefined;
    const customerKey = searchParams.get('customerKey');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));

    const allOrders = await getAllOrders();

    // Return detailed order history for a single customer key
    if (customerKey) {
      const customerOrders = allOrders.filter((o) => {
        if (o.isArchived || o.isTest) return false;
        const key = (o.customer.mobile || '').trim() || (o.customer.email || '').trim().toLowerCase() || o.userId || o.id;
        return key === customerKey;
      });
      return NextResponse.json({
        success: true,
        data: { orders: customerOrders },
      });
    }

    const result = computeCustomerDirectory(allOrders, {
      search,
      repeatOnly,
      dateFrom,
      dateTo,
      page,
      limit,
    });

    if (searchParams.get('format') === 'csv') {
      const csv = buildCsv(
        ['Name', 'Mobile', 'Email', 'City', 'State', 'Total Orders', 'Lifetime Value (INR)', 'Repeat Buyer', 'First Order', 'Last Order'],
        result.allFiltered.map((c) => [
          c.fullName,
          c.mobile,
          c.email || '',
          c.city,
          c.state,
          c.totalOrders,
          (c.lifetimeValuePaise / 100).toFixed(2),
          c.isRepeat ? 'Yes' : 'No',
          c.firstOrderDate,
          c.lastOrderDate,
        ])
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="lyven-customers-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        customers: result.items,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
      },
    });
  } catch (err: unknown) {
    console.error('[Admin Customers GET] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to load customers' }, { status: 500 });
  }
}
