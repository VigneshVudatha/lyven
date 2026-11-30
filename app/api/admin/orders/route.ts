import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedAdmin } from '@/lib/admin/auth';
import {
  getAllOrders,
  updateOrder,
  getOrderById,
  deleteTestOrder,
  markOrderAsTest,
  archiveOrder,
  deleteOrder,
  isTestOrder,
  recordAdminAuditLog,
} from '@/lib/db/repository';
import { buildCsv } from '@/lib/admin/portal-utils';
import {
  sendOrderStatusUpdateNotification,
  sendOrderCancellationNotification,
} from '@/lib/email/notifications';
import type { DashboardStats, FulfilmentStatus, PaymentStatus } from '@/types';
import {
  validateStatusTransition,
  validateTrackingUrl,
} from '@/lib/orders/tracking-lifecycle';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';

async function checkAdminApiRateLimit(req: NextRequest): Promise<Response | null> {
  const result = await checkRateLimit({
    endpoint: 'admin_api',
    identifier: extractClientIp(req),
    limit: 120,
    window: '1 m',
    windowMs: 60 * 1000,
    failureMode: 'fail-open',
  });
  return result.allowed ? null : createRateLimitErrorResponse(result);
}

export async function GET(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const rateLimitResp = await checkAdminApiRateLimit(req);
  if (rateLimitResp) return rateLimitResp;

  const { searchParams } = new URL(req.url);
  const allOrders = await getAllOrders();

  // Compute dashboard metrics
  const stats: DashboardStats = {
    totalOrders: allOrders.length,
    pendingOrders: allOrders.filter((o) => o.fulfilmentStatus === 'CONFIRMED').length,
    confirmedOrders: allOrders.filter((o) => o.fulfilmentStatus === 'CONFIRMED').length,
    processingOrders: allOrders.filter((o) => o.fulfilmentStatus === 'PROCESSING').length,
    readyForDispatchOrders: allOrders.filter((o) => o.fulfilmentStatus === 'READY_FOR_DISPATCH').length,
    shippedOrders: allOrders.filter((o) => o.fulfilmentStatus === 'SHIPPED').length,
    outForDeliveryOrders: allOrders.filter((o) => o.fulfilmentStatus === 'OUT_FOR_DELIVERY').length,
    deliveredOrders: allOrders.filter((o) => o.fulfilmentStatus === 'DELIVERED').length,
    cancelledOrders: allOrders.filter((o) => o.fulfilmentStatus === 'CANCELLED').length,
    failedDeliveryOrders: allOrders.filter((o) => o.fulfilmentStatus === 'FAILED_DELIVERY').length,
    returnedOrders: allOrders.filter((o) => o.fulfilmentStatus === 'RETURNED').length,
    paidCount: allOrders.filter((o) => o.paymentStatus === 'PAID').length,
    unpaidCount: allOrders.filter((o) => o.paymentStatus === 'PENDING').length,
    onlineRevenuePaise: allOrders
      .filter((o) => o.paymentMethod === 'ONLINE' && o.paymentStatus === 'PAID' && o.fulfilmentStatus !== 'CANCELLED' && o.fulfilmentStatus !== 'RETURNED')
      .reduce((acc, o) => acc + o.totalPaise, 0),
    codRevenuePaise: allOrders
      .filter((o) => o.paymentMethod === 'COD' && o.paymentStatus === 'PAID' && o.fulfilmentStatus !== 'CANCELLED' && o.fulfilmentStatus !== 'RETURNED')
      .reduce((acc, o) => acc + o.totalPaise, 0),
    codPendingPaise: allOrders
      .filter((o) => o.paymentMethod === 'COD' && o.paymentStatus === 'PENDING' && o.fulfilmentStatus !== 'CANCELLED' && o.fulfilmentStatus !== 'RETURNED')
      .reduce((acc, o) => acc + o.totalPaise, 0),
  };

  // Server-side filtering, sorting, and pagination
  const search = (searchParams.get('search') || '').trim().toLowerCase();
  const fulfilmentStatus = searchParams.get('fulfilmentStatus') || 'ALL';
  const paymentStatus = searchParams.get('paymentStatus') || 'ALL';
  const paymentMethod = searchParams.get('paymentMethod') || 'ALL';
  const archivedParam = searchParams.get('archived') || 'false';
  const dateFrom = searchParams.get('dateFrom');
  const dateTo = searchParams.get('dateTo');
  const sortBy = searchParams.get('sortBy') === 'totalPaise' ? 'totalPaise' : 'createdAt';
  const sortDir = searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc';

  let filtered = allOrders.filter((o) => {
    if (archivedParam === 'true' && !o.isArchived) return false;
    if (archivedParam === 'false' && o.isArchived) return false;
    if (fulfilmentStatus !== 'ALL' && o.fulfilmentStatus !== fulfilmentStatus) return false;
    if (paymentStatus !== 'ALL' && o.paymentStatus !== paymentStatus) return false;
    if (paymentMethod !== 'ALL' && o.paymentMethod !== paymentMethod) return false;

    if (dateFrom) {
      const fromMs = new Date(`${dateFrom}T00:00:00.000Z`).getTime();
      if (Number.isFinite(fromMs) && new Date(o.createdAt).getTime() < fromMs) return false;
    }
    if (dateTo) {
      const toMs = new Date(`${dateTo}T23:59:59.999Z`).getTime();
      if (Number.isFinite(toMs) && new Date(o.createdAt).getTime() > toMs) return false;
    }

    if (search) {
      const hay = [
        o.orderRef,
        o.customer.fullName,
        o.customer.mobile,
        o.customer.email || '',
        o.trackingId || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  filtered = filtered.sort((a, b) => {
    const aVal = sortBy === 'totalPaise' ? a.totalPaise : new Date(a.createdAt).getTime();
    const bVal = sortBy === 'totalPaise' ? b.totalPaise : new Date(b.createdAt).getTime();
    return sortDir === 'asc' ? aVal - bVal : bVal - aVal;
  });

  if (searchParams.get('format') === 'csv') {
    const csv = buildCsv(
      [
        'Order Ref',
        'Created At',
        'Customer Name',
        'Mobile',
        'Email',
        'City',
        'State',
        'PIN',
        'Payment Method',
        'Payment Status',
        'Fulfilment Status',
        'Total (INR)',
        'Courier',
        'Tracking ID',
      ],
      filtered.map((o) => [
        o.orderRef,
        o.createdAt,
        o.customer.fullName,
        o.customer.mobile,
        o.customer.email || '',
        o.customer.city,
        o.customer.state,
        o.customer.pinCode,
        o.paymentMethod,
        o.paymentStatus,
        o.fulfilmentStatus,
        (o.totalPaise / 100).toFixed(2),
        o.courierName || '',
        o.trackingId || '',
      ])
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="lyven-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const pageParam = parseInt(searchParams.get('page') || '', 10);
  const limitParam = parseInt(searchParams.get('limit') || '', 10);
  const isPaginated = Number.isFinite(pageParam) || Number.isFinite(limitParam);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 20;
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pagedOrders = isPaginated ? filtered.slice((page - 1) * limit, page * limit) : filtered;

  return NextResponse.json({
    success: true,
    data: {
      orders: pagedOrders,
      stats,
      pagination: {
        total,
        page,
        limit,
        totalPages,
      },
    },
  });
}

export async function PATCH(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const rateLimitResp = await checkAdminApiRateLimit(req);
  if (rateLimitResp) return rateLimitResp;

  try {
    const body = await req.json();
    const {
      orderId,
      fulfilmentStatus,
      paymentStatus,
      courierName,
      trackingId,
      trackingUrl,
      notes,
      trackingNote,
      dispatchedAt,
      deliveredAt,
      cancellationReason,
      allowCorrectionOverride,
      correctionReason,
      isTest,
      isArchived,
    } = body;

    if (!orderId) {
      return NextResponse.json({ success: false, error: 'Order ID is required' }, { status: 400 });
    }

    const order = await getOrderById(orderId);
    if (!order) {
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
    }

    // Explicit archive / restore
    if (isArchived !== undefined) {
      const archived = await archiveOrder(orderId, Boolean(isArchived));
      await recordAdminAuditLog({
        actionType: isArchived ? 'ORDER_ARCHIVED' : 'ORDER_RESTORED',
        entityType: 'ORDER',
        entityId: order.orderRef,
        metadata: { orderId },
      });
      return NextResponse.json({
        success: true,
        message: isArchived ? 'Order archived successfully' : 'Order restored successfully',
        data: archived,
      });
    }

    // Explicit test tagging
    if (isTest !== undefined) {
      await markOrderAsTest(orderId, Boolean(isTest));
      await recordAdminAuditLog({
        actionType: isTest ? 'ORDER_MARKED_TEST' : 'ORDER_UNMARKED_TEST',
        entityType: 'ORDER',
        entityId: order.orderRef,
        metadata: { orderId },
      });
    }

    // Validate status transition on server
    if (fulfilmentStatus) {
      const transition = validateStatusTransition(
        order.fulfilmentStatus,
        fulfilmentStatus as FulfilmentStatus,
        {
          allowCorrectionOverride: Boolean(allowCorrectionOverride),
          correctionReason: typeof correctionReason === 'string' ? correctionReason : undefined,
        }
      );
      if (!transition.valid) {
        return NextResponse.json(
          { success: false, error: transition.error || 'Invalid status transition' },
          { status: 400 }
        );
      }
    }

    // Validate trackingUrl scheme (http/https only)
    let normalizedTrackingUrl = trackingUrl;
    if (trackingUrl !== undefined) {
      const urlCheck = validateTrackingUrl(trackingUrl);
      if (!urlCheck.valid) {
        return NextResponse.json(
          { success: false, error: urlCheck.error || 'Invalid tracking URL' },
          { status: 400 }
        );
      }
      normalizedTrackingUrl = urlCheck.normalized;
    }

    // Validate optional manual timestamps
    const parseOptionalTimestamp = (val: unknown, label: string): { valid: boolean; value?: string; error?: string } => {
      if (val === undefined) return { valid: true };
      if (val === null || val === '') return { valid: true, value: '' };
      if (typeof val !== 'string') return { valid: false, error: `${label} must be an ISO date string` };
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) return { valid: false, error: `${label} is not a valid date/time` };
      return { valid: true, value: d.toISOString() };
    };

    const dispCheck = parseOptionalTimestamp(dispatchedAt, 'Dispatch timestamp');
    if (!dispCheck.valid) {
      return NextResponse.json({ success: false, error: dispCheck.error }, { status: 400 });
    }
    const delivCheck = parseOptionalTimestamp(deliveredAt, 'Delivery timestamp');
    if (!delivCheck.valid) {
      return NextResponse.json({ success: false, error: delivCheck.error }, { status: 400 });
    }

    const updates: any = {};
    if (fulfilmentStatus) updates.fulfilmentStatus = fulfilmentStatus as FulfilmentStatus;
    if (paymentStatus) updates.paymentStatus = paymentStatus as PaymentStatus;
    if (courierName !== undefined) updates.courierName = typeof courierName === 'string' ? courierName.trim() : courierName;
    if (trackingId !== undefined) updates.trackingId = typeof trackingId === 'string' ? trackingId.trim() : trackingId;
    if (normalizedTrackingUrl !== undefined) updates.trackingUrl = normalizedTrackingUrl;
    if (notes !== undefined) updates.notes = notes;
    if (trackingNote !== undefined) updates.trackingNote = typeof trackingNote === 'string' ? trackingNote.trim() : '';
    if (dispCheck.value !== undefined) updates.dispatchedAt = dispCheck.value;
    if (delivCheck.value !== undefined) updates.deliveredAt = delivCheck.value;
    if (cancellationReason !== undefined) updates.cancellationReason = cancellationReason;

    const updated = await updateOrder(orderId, updates, 'admin', {
      allowCorrectionOverride: Boolean(allowCorrectionOverride),
      correctionReason: typeof correctionReason === 'string' ? correctionReason : undefined,
    });

    await recordAdminAuditLog({
      actionType:
        fulfilmentStatus === 'CANCELLED' && order.fulfilmentStatus !== 'CANCELLED'
          ? 'ORDER_CANCELLED'
          : 'ORDER_UPDATED',
      entityType: 'ORDER',
      entityId: order.orderRef,
      metadata: {
        orderId,
        previousStatus: order.fulfilmentStatus,
        newStatus: fulfilmentStatus || order.fulfilmentStatus,
        paymentStatus: paymentStatus || order.paymentStatus,
      },
    });

    // Dispatch status update or cancellation notifications
    try {
      if (updated) {
        if (fulfilmentStatus === 'CANCELLED' && order.fulfilmentStatus !== 'CANCELLED') {
          await sendOrderCancellationNotification(updated, cancellationReason);
        } else if (fulfilmentStatus && fulfilmentStatus !== order.fulfilmentStatus) {
          await sendOrderStatusUpdateNotification(updated, order.fulfilmentStatus, fulfilmentStatus);
        }
      }
    } catch (notifErr: any) {
      console.warn('[Notifications] Admin order update notification warning:', notifErr?.message || notifErr);
    }

    return NextResponse.json({
      success: true,
      message: 'Order updated successfully',
      data: updated,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: 'Update failed' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const isAuthed = await isAuthenticatedAdmin(req);
  if (!isAuthed) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const rateLimitResp = await checkAdminApiRateLimit(req);
  if (rateLimitResp) return rateLimitResp;

  try {
    const { searchParams } = new URL(req.url);
    let orderId = searchParams.get('orderId');
    const hardDeleteParam = searchParams.get('hardDelete');
    let hardDelete = hardDeleteParam !== 'false';

    // Also support JSON body if sent via fetch DELETE with body
    if (!orderId) {
      const body = await req.json().catch(() => ({}));
      orderId = body.orderId;
      if (body.hardDelete !== undefined) hardDelete = Boolean(body.hardDelete);
    }

    if (!orderId) {
      return NextResponse.json({ success: false, error: 'Order ID is required' }, { status: 400 });
    }

    const existingOrder = await getOrderById(orderId);
    if (!existingOrder) {
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
    }

    // Route verified test-order deletion through deleteTestOrder for idempotent once-only stock restoration
    if (hardDelete && isTestOrder(existingOrder)) {
      const testDel = await deleteTestOrder(orderId, true);
      if (!testDel.success) {
        return NextResponse.json(
          { success: false, error: testDel.error || 'Failed to delete test order' },
          { status: 500 }
        );
      }
      await recordAdminAuditLog({
        actionType: 'TEST_ORDER_DELETED',
        entityType: 'ORDER',
        entityId: existingOrder.orderRef,
        metadata: {
          orderId,
          fulfilmentStatus: existingOrder.fulfilmentStatus,
          paymentStatus: existingOrder.paymentStatus,
          restoredStockUnits: testDel.restoredStockUnits || 0,
        },
      });
      return NextResponse.json({
        success: true,
        message: testDel.message,
        restoredStockUnits: testDel.restoredStockUnits || 0,
        permanentlyDeleted: true,
      });
    }

    const result = await deleteOrder(orderId, hardDelete);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Failed to delete order',
        },
        { status: 500 }
      );
    }

    await recordAdminAuditLog({
      actionType: result.archived ? 'ORDER_ARCHIVED' : 'ORDER_DELETED',
      entityType: 'ORDER',
      entityId: existingOrder.orderRef,
      metadata: {
        orderId,
        fulfilmentStatus: existingOrder.fulfilmentStatus,
        paymentStatus: existingOrder.paymentStatus,
      },
    });

    return NextResponse.json({
      success: true,
      message: result.message,
      archived: result.archived,
      permanentlyDeleted: result.permanentlyDeleted,
    });
  } catch (err: any) {
    console.error('[Admin Orders DELETE] Unexpected error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Delete operation failed' }, { status: 500 });
  }
}
