import { NextRequest, NextResponse } from 'next/server';
import { getOrderByRef } from '@/lib/db/repository';
import { verifyOrderLookupToken, verifyMobileLast4 } from '@/lib/orders/lookup-token';

const GENERIC_VERIFICATION_ERROR =
  'Order could not be verified. Please check your order reference and verification details.';

export async function POST(req: NextRequest) {
  try {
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

    // Authorized: return order details & delivery address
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
