import { NextRequest, NextResponse } from 'next/server';
import { validateCheckoutPayload } from '@/lib/validation';
import { isSupabaseConfigured } from '@/lib/supabase/admin';
import { generateOrderRef, calculateTotals, sanitize } from '@/lib/utils';
import type { CheckoutPayload, Order, OrderItem, PaymentRecord } from '@/types';

import {
  hasIdempotencyKey,
  getOrderByKey,
  saveOrder,
  savePayment,
  deductVariantStock,
  getAuthoritativeItemDetails,
  inMemoryOrders as orders,
  inMemoryPayments as payments,
} from '@/lib/db/repository';
import { sendAdminOrderNotification, sendCustomerOrderConfirmation } from '@/lib/email/notifications';
import { createClient } from '@/lib/supabase/server';
import { generateOrderLookupToken } from '@/lib/orders/lookup-token';
import {
  extractClientIp,
  checkRateLimit,
  createRateLimitErrorResponse,
} from '@/lib/security/rate-limit';

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const rateLimitResult = await checkRateLimit({
      endpoint: 'orders_create',
      identifier: clientIp,
      limit: 6,
      window: '10 m',
      windowMs: 10 * 60 * 1000,
      failureMode: 'fail-open',
    });

    if (!rateLimitResult.allowed) {
      return createRateLimitErrorResponse(rateLimitResult);
    }

    // Mandatory server-side customer authentication (never trust client identity)
    const supabaseUserClient = await createClient();
    const {
      data: { user: authUser },
      error: authError,
    } = await supabaseUserClient.auth.getUser();

    if (authError || !authUser?.id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Authentication required. Please sign in to place an order.',
          code: 'AUTH_REQUIRED',
        },
        { status: 401 }
      );
    }

    const body: CheckoutPayload = await req.json();

    // Idempotency check
    if (await hasIdempotencyKey(body.idempotencyKey)) {
      const existingOrder = await getOrderByKey(body.idempotencyKey);
      if (existingOrder) {
        let lookupToken: string | undefined;
        try {
          lookupToken = generateOrderLookupToken(existingOrder.orderRef);
        } catch {
          // If signing secret is absent, omit token rather than failing idempotent lookup
        }
        return NextResponse.json({
          success: true,
          data: {
            orderId: existingOrder.id,
            orderRef: existingOrder.orderRef,
            totalPaise: existingOrder.totalPaise,
            paymentMethod: existingOrder.paymentMethod,
            razorpayOrderId: existingOrder.razorpayOrderId,
            razorpayKeyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
            lookupToken,
          },
        });
      }
    }

    // Validate payload
    const errors = validateCheckoutPayload(body);
    if (errors.length > 0) {
      return NextResponse.json(
        { success: false, error: errors[0].message, errors },
        { status: 400 }
      );
    }

    // Authoritative check: Supabase must be configured to place real orders
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: 'Order processing is temporarily unavailable. Product catalog could not be verified with database.',
          code: 'DATABASE_UNAVAILABLE',
        },
        { status: 503 }
      );
    }

    // Validate items against authoritative Supabase database product & variant data
    const orderItems: OrderItem[] = [];

    for (const item of body.items) {
      if (!item.productId || !item.variantId) {
        return NextResponse.json(
          { success: false, error: 'Product ID and Variant ID are required for all items' },
          { status: 400 }
        );
      }

      let details;
      try {
        details = await getAuthoritativeItemDetails(item.productId, item.variantId);
      } catch (itemErr: any) {
        const msg = itemErr?.message || 'Item validation failed';
        if (msg.includes('DATABASE_UNAVAILABLE') || msg.includes('DATABASE_ERROR')) {
          return NextResponse.json(
            { success: false, error: 'Database service unavailable. Unable to verify product pricing and inventory.', code: 'DATABASE_ERROR' },
            { status: 503 }
          );
        }
        if (msg.includes('VARIANT_NOT_FOUND')) {
          return NextResponse.json(
            { success: false, error: `Invalid variant: ${item.variantId}` },
            { status: 400 }
          );
        }
        if (msg.includes('VARIANT_MISMATCH')) {
          return NextResponse.json(
            { success: false, error: `Variant does not match the requested product: ${item.productId}` },
            { status: 400 }
          );
        }
        if (msg.includes('PRODUCT_NOT_FOUND') || msg.includes('PRODUCT_UNPUBLISHED') || msg.includes('VARIANT_INACTIVE')) {
          return NextResponse.json(
            { success: false, error: `Product or variant is currently not available for purchase` },
            { status: 400 }
          );
        }
        return NextResponse.json(
          { success: false, error: msg },
          { status: 400 }
        );
      }

      const { product, variant } = details;

      // Validate quantity limits
      if (item.quantity < 1 || item.quantity > 5) {
        return NextResponse.json(
          { success: false, error: `Invalid quantity for ${product.name}. Allowed range: 1 to 5 units.` },
          { status: 400 }
        );
      }

      // Check authoritative stock from database
      if (variant.quantity < item.quantity) {
        return NextResponse.json(
          {
            success: false,
            error: `Insufficient stock for ${product.name} (${variant.size}). Only ${variant.quantity} available.`,
            code: 'INSUFFICIENT_STOCK',
          },
          { status: 400 }
        );
      }

      // Use strictly SERVER-SIDE authoritative price from Supabase database (never trust client)
      orderItems.push({
        productId: product.id,
        variantId: variant.id,
        sku: variant.sku,
        name: product.name,
        slug: product.slug,
        size: variant.size,
        color: variant.color,
        quantity: item.quantity,
        unitPricePaise: product.pricePaise,
        totalPricePaise: product.pricePaise * item.quantity,
        image: product.images[0]?.url || '',
      });
    }

    // Calculate totals from server-side data
    const { subtotalPaise, deliveryChargePaise, taxPaise, totalPaise } = calculateTotals(
      orderItems.map((i) => ({ unitPricePaise: i.unitPricePaise, quantity: i.quantity })),
      0, // delivery charge
      0  // tax rate
    );

    const orderRef = generateOrderRef();
    const orderId = `order_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let razorpayOrderId: string | undefined;

    // Create Razorpay order for online payment
    if (body.paymentMethod === 'ONLINE') {
      const rzpKeyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID)?.trim();
      const rzpKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

      if (
        !rzpKeyId ||
        !rzpKeySecret ||
        rzpKeyId.includes('demoKey') ||
        rzpKeySecret.includes('demoSecret')
      ) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Online payment gateway is not yet configured. Please select Cash on Delivery (COD) to place your order, or contact us on WhatsApp.',
          },
          { status: 503 }
        );
      }

      // Check mode format: must start with rzp_test_ or rzp_live_
      const isTestKey = rzpKeyId.startsWith('rzp_test_');
      const isLiveKey = rzpKeyId.startsWith('rzp_live_');
      if (!isTestKey && !isLiveKey) {
        console.error('[Razorpay Config Error] Invalid key_id format. Must start with rzp_test_ or rzp_live_');
        return NextResponse.json(
          { success: false, error: 'Payment gateway configuration error. Please choose Cash on Delivery (COD).' },
          { status: 503 }
        );
      }

      // Ensure amount is integer in paise and at least 100 paise (₹1)
      const orderAmountPaise = Math.round(Number(totalPaise));
      if (isNaN(orderAmountPaise) || orderAmountPaise < 100) {
        return NextResponse.json(
          { success: false, error: 'Order total must be at least ₹1 (100 paise)' },
          { status: 400 }
        );
      }

      try {
        const Razorpay = (await import('razorpay')).default;
        const rzp = new Razorpay({
          key_id: rzpKeyId,
          key_secret: rzpKeySecret,
        });

        const rzpOrder = await rzp.orders.create({
          amount: orderAmountPaise,
          currency: 'INR',
          receipt: orderRef.slice(0, 40),
          notes: {
            orderRef,
          },
        });

        razorpayOrderId = rzpOrder.id;
      } catch (err: any) {
        const upstreamStatus = err?.statusCode || (err?.error?.code ? 400 : 500);
        const errorCode = err?.error?.code || 'RAZORPAY_ERROR';
        const errorDesc = err?.error?.description || err?.message || 'Upstream provider rejected order creation';

        console.error('[Razorpay Order Creation Failed]', {
          upstreamStatus,
          errorCode,
          errorDesc,
          keyMode: isLiveKey ? 'live' : 'test',
          orderRef,
          amountPaise: orderAmountPaise,
        });

        const isAuthError = upstreamStatus === 401 || String(errorDesc).toLowerCase().includes('auth');
        const userFacingMessage = isAuthError
          ? 'Payment gateway authorization failed. Please contact support or select Cash on Delivery (COD).'
          : 'Razorpay service temporarily unavailable. Please select Cash on Delivery (COD) or try again later.';

        return NextResponse.json(
          {
            success: false,
            error: userFacingMessage,
            code: errorCode,
          },
          { status: 503 }
        );
      }
    }

    // Create order associated strictly with verified server-side authUser.id
    const order: Order & { idempotencyKey: string } = {
      id: orderId,
      orderRef,
      userId: authUser.id,
      customer: {
        fullName: sanitize(body.customer.fullName),
        mobile: body.customer.mobile,
        email: body.customer.email || undefined,
        houseFlat: sanitize(body.customer.houseFlat),
        streetLocality: sanitize(body.customer.streetLocality),
        city: sanitize(body.customer.city),
        state: body.customer.state,
        pinCode: body.customer.pinCode,
        deliveryInstructions: body.customer.deliveryInstructions
          ? sanitize(body.customer.deliveryInstructions)
          : undefined,
      },
      items: orderItems,
      subtotalPaise,
      deliveryChargePaise,
      taxPaise,
      totalPaise,
      paymentMethod: body.paymentMethod,
      paymentStatus: body.paymentMethod === 'COD' ? 'PENDING' : 'PENDING',
      fulfilmentStatus: 'CONFIRMED',
      razorpayOrderId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      idempotencyKey: body.idempotencyKey,
    };

    // Store order in Supabase
    await saveOrder(order);

    // Safely dispatch transactional notifications before returning response (awaiting so Serverless does not abort)
    try {
      await Promise.allSettled([
        sendAdminOrderNotification(order),
        order.customer.email ? sendCustomerOrderConfirmation(order) : Promise.resolve(),
      ]);
    } catch (notifErr: any) {
      console.warn('[Notifications] Order creation notification dispatch warning:', notifErr?.message || notifErr);
    }

    // Deduct stock for COD
    if (body.paymentMethod === 'COD') {
      for (const item of body.items) {
        await deductVariantStock(item.variantId, item.quantity);
      }
    }

    // Create payment record for online orders
    if (body.paymentMethod === 'ONLINE' && razorpayOrderId) {
      const paymentRecord: PaymentRecord = {
        id: `pay_${Date.now()}`,
        orderId,
        orderRef,
        razorpayOrderId,
        verified: false,
        amountPaise: totalPaise,
        currency: 'INR',
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await savePayment(paymentRecord);
    }

    let lookupToken: string | undefined;
    try {
      lookupToken = generateOrderLookupToken(orderRef);
    } catch {
      // Omit lookup token if signing secret is unconfigured; /api/orders/lookup fails closed
    }

    return NextResponse.json({
      success: true,
      data: {
        orderId,
        orderRef,
        totalPaise,
        paymentMethod: body.paymentMethod,
        razorpayOrderId,
        razorpayKeyId: (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID)?.trim(),
        lookupToken,
      },
    });
  } catch (err: any) {
    console.error('Order creation error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Export orders map for other routes
export { orders, payments };
