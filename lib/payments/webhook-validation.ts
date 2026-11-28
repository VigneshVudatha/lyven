export interface WebhookPaymentVerificationInput {
  event: string;
  orderTotalPaise: number;
  expectedRazorpayOrderId?: string | null;
  payloadRazorpayOrderId?: string | null;
  paymentAmountPaise?: unknown;
  paymentCurrency?: unknown;
  orderPaidAmountPaise?: unknown;
  orderAmountPaise?: unknown;
  orderCurrency?: unknown;
}

export interface WebhookPaymentVerificationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verify Razorpay webhook order ID, captured amount (in paise), and currency (INR)
 * against the authoritative order record before transitioning an order to PAID.
 */
export function validateWebhookPaymentDetails(
  input: WebhookPaymentVerificationInput
): WebhookPaymentVerificationResult {
  if (
    !input.expectedRazorpayOrderId ||
    !input.payloadRazorpayOrderId ||
    input.payloadRazorpayOrderId !== input.expectedRazorpayOrderId
  ) {
    return { valid: false, reason: 'Razorpay order ID mismatch' };
  }

  if (input.event === 'payment.captured' || input.event === 'order.paid') {
    const amount =
      input.paymentAmountPaise !== undefined && input.paymentAmountPaise !== null
        ? input.paymentAmountPaise
        : input.orderPaidAmountPaise !== undefined && input.orderPaidAmountPaise !== null
        ? input.orderPaidAmountPaise
        : input.orderAmountPaise;

    const currency =
      input.paymentCurrency !== undefined && input.paymentCurrency !== null
        ? input.paymentCurrency
        : input.orderCurrency;

    if (
      typeof amount !== 'number' ||
      !Number.isFinite(amount) ||
      amount !== input.orderTotalPaise
    ) {
      return { valid: false, reason: 'Captured payment amount mismatch' };
    }

    if (typeof currency !== 'string' || currency.trim().toUpperCase() !== 'INR') {
      return { valid: false, reason: 'Payment currency mismatch' };
    }
  }

  return { valid: true };
}
