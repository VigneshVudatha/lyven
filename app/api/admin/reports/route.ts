import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import { getAllOrders } from '@/lib/db/repository';
import { computeReportsSummary, buildCsv, type DatePreset } from '@/lib/admin/portal-utils';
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

    const orders = await getAllOrders();
    const report = computeReportsSummary(orders, preset, from, to);

    if (searchParams.get('format') === 'csv') {
      const csv = buildCsv(
        [
          'Order Ref',
          'Date',
          'Customer',
          'Payment Method',
          'Payment Status',
          'Fulfilment Status',
          'Subtotal (INR)',
          'Total (INR)',
        ],
        report.orders.map((o) => [
          o.orderRef,
          o.createdAt,
          o.customer.fullName,
          o.paymentMethod,
          o.paymentStatus,
          o.fulfilmentStatus,
          (o.subtotalPaise / 100).toFixed(2),
          (o.totalPaise / 100).toFixed(2),
        ])
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="lyven-sales-report-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        totalOrders: report.totalOrders,
        grossSalesPaise: report.grossSalesPaise,
        netSalesPaise: report.netSalesPaise,
        paidRevenuePaise: report.paidRevenuePaise,
        pendingCodPaise: report.pendingCodPaise,
        onlinePaidPaise: report.onlinePaidPaise,
        codPaidPaise: report.codPaidPaise,
        taxableValuePaise: report.taxableValuePaise,
        totalGstPaise: report.totalGstPaise,
        productPerformance: report.productPerformance,
      },
    });
  } catch (err: unknown) {
    console.error('[Admin Reports GET] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
