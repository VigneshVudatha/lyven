import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  getOrderByRazorpayOrderId,
  updateOrder,
  deductVariantStock,
  getPaymentByOrderId,
  updatePayment,
  transitionOrderToPaid,
} from '@/lib/db/repository';
import { sendPaymentSuccessNotification } from '@/lib/email/notifications';
import { validateWebhookPaymentDetails } from '@/lib/payments/webhook-validation';

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature');
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

    // Fail-closed: Reject all requests with 500 if the secret is not configured
    if (!webhookSecret) {
      console.error('[Webhook] Gateway configuration error: RAZORPAY_WEBHOOK_SECRET is not configured');
      return NextResponse.json(
        { success: false, error: 'Webhook gateway secret is not configured' },
        { status: 500 }
      );
    }

    if (!signature) {
      return NextResponse.json(
        { success: false, error: 'Missing x-razorpay-signature header' },
        { status: 400 }
      );
    }

    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    const isSignatureValid = signatureSafeEqual(expectedSignature, signature);

    if (!isSignatureValid) {
      console.warn('[Webhook] Invalid Razorpay webhook signature');
      return NextResponse.json(
        { success: false, error: 'Invalid webhook signature' },
        { status: 400 }
      );
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event;
    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;

    const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;
    const rzpPaymentId = paymentEntity?.id;

    if (!rzpOrderId) {
      // Event without order ID (e.g., test ping), acknowledge gracefully
      return NextResponse.json({ status: 'ignored_no_order_id' });
    }

    // Lookup order by razorpayOrderId
    const order = await getOrderByRazorpayOrderId(rzpOrderId);
    if (!order) {
      console.warn(`[Webhook] Order not found for Razorpay order ID: ${rzpOrderId}`);
      return NextResponse.json({ status: 'order_not_found' });
    }

    const paymentValidation = validateWebhookPaymentDetails({
      event,
      orderTotalPaise: order.totalPaise,
      expectedRazorpayOrderId: order.razorpayOrderId,
      payloadRazorpayOrderId: rzpOrderId,
      paymentAmountPaise: paymentEntity?.amount,
      paymentCurrency: paymentEntity?.currency,
      orderPaidAmountPaise: orderEntity?.amount_paid,
      orderAmountPaise: orderEntity?.amount,
      orderCurrency: orderEntity?.currency,
    });

    if (!paymentValidation.valid) {
      console.warn(
        `[Webhook] Rejected ${event} for order ${order.orderRef}: ${paymentValidation.reason}`
      );
      return NextResponse.json(
        { success: false, error: 'Webhook payment verification failed' },
        { status: 400 }
      );
    }

    if (event === 'payment.captured' || event === 'order.paid') {
      // Concurrency-safe atomic claim of the transition to PAID
      const claim = await transitionOrderToPaid(
        order.id,
        rzpPaymentId || order.razorpayPaymentId || 'WEBHOOK'
      );

      if (claim.success && claim.order) {
        const paidOrder = claim.order;

        // Deduct inventory stock: ONLY executed by the winning claim
        for (const item of paidOrder.items) {
          await deductVariantStock(item.variantId, item.quantity);
        }

        // Update payment record
        const paymentRecord = await getPaymentByOrderId(paidOrder.id);
        if (paymentRecord) {
          await updatePayment(paidOrder.id, {
            razorpayPaymentId: rzpPaymentId || paymentRecord.razorpayPaymentId,
            verified: true,
            status: 'PAID',
          });
        }

        // Dispatch payment success notifications: ONLY executed by the winning claim
        try {
          await sendPaymentSuccessNotification(
            paidOrder,
            rzpPaymentId || paidOrder.razorpayPaymentId || 'WEBHOOK'
          );
        } catch (notifErr: any) {
          console.warn('[Notifications] Webhook payment notification warning:', notifErr?.message || notifErr);
        }

        console.log(`[Webhook] Order ${paidOrder.orderRef} atomically claimed as PAID via webhook event: ${event}`);
      } else {
        console.log(`[Webhook] Order ${order.orderRef} was already claimed as PAID. Skipping duplicate processing.`);
      }
    } else if (event === 'payment.failed') {
      if (order.paymentStatus !== 'PAID') {
        await updateOrder(order.id, {
          paymentStatus: 'FAILED',
        });
        console.log(`[Webhook] Order ${order.orderRef} marked as FAILED via webhook event: ${event}`);
      }
    }

    return NextResponse.json({ status: 'ok', event, orderRef: order.orderRef });
  } catch (err: any) {
    console.error('[Webhook] Processing error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal webhook error' },
      { status: 500 }
    );
  }
}

function signatureSafeEqual(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}
