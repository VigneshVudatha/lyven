import { NextRequest, NextResponse } from 'next/server';
import { getOrderByRef, getOrderStatusHistory } from '@/lib/db/repository';
import { verifyOrderLookupToken, verifyMobileLast4 } from '@/lib/orders/lookup-token';
import { buildCustomerTrackingHistory } from '@/lib/orders/tracking-lifecycle';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';

const GENERIC_VERIFICATION_ERROR =
  'Order could not be verified. Please check your order reference and verification details.';
const FIFTEEN_MIN_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);

    // 1. Enforce IP-wide rate limit (20 per IP / 15 minutes, fail-closed)
    const ipLimitResult = await checkRateLimit({
      endpoint: 'orders_lookup_ip',
      identifier: clientIp,
      limit: 20,
      window: '15 m',
      windowMs: FIFTEEN_MIN_MS,
      failureMode: 'fail-closed',
    });

    if (!ipLimitResult.allowed) {
      return createRateLimitErrorResponse(ipLimitResult);
    }

    const body = await req.json().catch(() => ({}));
    const ref = typeof body?.ref === 'string' ? body.ref.trim() : '';
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const mobileLast4 = typeof body?.mobileLast4 === 'string' ? body.mobileLast4.trim() : '';

    if (!ref || !/^[A-Za-z0-9_-]{4,64}$/.test(ref)) {
      return NextResponse.json(
        { success: false, error: 'A valid order reference is required' },
        { status: 400 }
      );
    }

    // 2. Enforce IP + normalized orderRef limit (8 per IP + ref / 15 minutes, fail-closed)
    const ipRefLimitResult = await checkRateLimit({
      endpoint: 'orders_lookup_ip_ref',
      identifier: `${clientIp}:${ref.toUpperCase()}`,
      limit: 8,
      window: '15 m',
      windowMs: FIFTEEN_MIN_MS,
      failureMode: 'fail-closed',
    });

    if (!ipRefLimitResult.allowed) {
      return createRateLimitErrorResponse(ipRefLimitResult);
    }

    // Require at least one verification factor (signed token or 4-digit mobile suffix)
    if (!token && !mobileLast4) {
      return NextResponse.json(
        {
          success: false,
          error: 'Verification required. Please provide the last 4 digits of your registered mobile number.',
          code: 'VERIFICATION_REQUIRED',
        },
        { status: 401 }
      );
    }

    // Validate mobileLast4 format when provided without a token
    if (!token && mobileLast4 && !/^\d{4}$/.test(mobileLast4)) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid 4-digit mobile number' },
        { status: 400 }
      );
    }

    const order = await getOrderByRef(ref);

    // Use identical generic error whether order does not exist or verification fails
    if (!order) {
      return NextResponse.json(
        { success: false, error: GENERIC_VERIFICATION_ERROR },
        { status: 403 }
      );
    }

    const tokenValid = token ? verifyOrderLookupToken(token, order.orderRef) : false;
    const mobileValid = mobileLast4 ? verifyMobileLast4(mobileLast4, order.customer.mobile) : false;

    if (!tokenValid && !mobileValid) {
      return NextResponse.json(
        { success: false, error: GENERIC_VERIFICATION_ERROR },
        { status: 403 }
      );
    }

    const rawHistory = await getOrderStatusHistory(order.id);
    const trackingHistory = buildCustomerTrackingHistory(order, rawHistory);

    // Authorized: return order details & delivery address (never internal admin notes)
    return NextResponse.json({
      success: true,
      data: {
        orderId: order.id,
        orderRef: order.orderRef,
        items: order.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          sku: item.sku,
          name: item.name,
          size: item.size,
          color: item.color,
          quantity: item.quantity,
          unitPricePaise: item.unitPricePaise,
          totalPricePaise: item.totalPricePaise,
          image: item.image,
        })),
        subtotalPaise: order.subtotalPaise,
        deliveryChargePaise: order.deliveryChargePaise,
        taxPaise: order.taxPaise,
        totalPaise: order.totalPaise,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        fulfilmentStatus: order.fulfilmentStatus,
        createdAt: order.createdAt,
        dispatchedAt: order.dispatchedAt,
        deliveredAt: order.deliveredAt,
        trackingNote: order.trackingNote,
        trackingHistory,
        customer: {
          fullName: order.customer.fullName,
          houseFlat: order.customer.houseFlat,
          streetLocality: order.customer.streetLocality,
          city: order.customer.city,
          state: order.customer.state,
          pinCode: order.customer.pinCode,
        },
        deliveryCity: order.customer.city,
        deliveryState: order.customer.state,
        deliveryPinCode: order.customer.pinCode,
        courierName: order.courierName,
        trackingId: order.trackingId,
        trackingUrl: order.trackingUrl,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Unable to process order lookup' },
      { status: 500 }
    );
  }
}
