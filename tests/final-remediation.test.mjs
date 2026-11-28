import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateWebhookPaymentDetails } from '../lib/payments/webhook-validation.ts';
import { validateUploadedImageBytes } from '../lib/security/upload-validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function readSource(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

test('Razorpay webhook validation accepts exact matching amount (paise), INR currency, and order ID', () => {
  const res = validateWebhookPaymentDetails({
    event: 'payment.captured',
    orderTotalPaise: 40000,
    expectedRazorpayOrderId: 'order_RzpValid123',
    payloadRazorpayOrderId: 'order_RzpValid123',
    paymentAmountPaise: 40000,
    paymentCurrency: 'INR',
  });
  assert.equal(res.valid, true);

  const orderPaidRes = validateWebhookPaymentDetails({
    event: 'order.paid',
    orderTotalPaise: 80000,
    expectedRazorpayOrderId: 'order_RzpOrderPaid456',
    payloadRazorpayOrderId: 'order_RzpOrderPaid456',
    orderPaidAmountPaise: 80000,
    orderCurrency: 'INR',
  });
  assert.equal(orderPaidRes.valid, true);
});

test('Razorpay webhook validation rejects incorrect amount, non-INR currency, and order ID mismatch', () => {
  const amountMismatch = validateWebhookPaymentDetails({
    event: 'payment.captured',
    orderTotalPaise: 40000,
    expectedRazorpayOrderId: 'order_RzpValid123',
    payloadRazorpayOrderId: 'order_RzpValid123',
    paymentAmountPaise: 100, // underpaid
    paymentCurrency: 'INR',
  });
  assert.equal(amountMismatch.valid, false);
  assert.match(amountMismatch.reason || '', /amount/i);

  const currencyMismatch = validateWebhookPaymentDetails({
    event: 'payment.captured',
    orderTotalPaise: 40000,
    expectedRazorpayOrderId: 'order_RzpValid123',
    payloadRazorpayOrderId: 'order_RzpValid123',
    paymentAmountPaise: 40000,
    paymentCurrency: 'USD',
  });
  assert.equal(currencyMismatch.valid, false);
  assert.match(currencyMismatch.reason || '', /currency/i);

  const orderIdMismatch = validateWebhookPaymentDetails({
    event: 'payment.captured',
    orderTotalPaise: 40000,
    expectedRazorpayOrderId: 'order_RzpExpected',
    payloadRazorpayOrderId: 'order_RzpDifferent',
    paymentAmountPaise: 40000,
    paymentCurrency: 'INR',
  });
  assert.equal(orderIdMismatch.valid, false);
  assert.match(orderIdMismatch.reason || '', /order id/i);
});

test('Webhook route runs validateWebhookPaymentDetails before transitionOrderToPaid and deductVariantStock', () => {
  const webhookSrc = readSource('app/api/payments/webhook/route.ts');
  const validateIdx = webhookSrc.indexOf('validateWebhookPaymentDetails(');
  const rejectReturnIdx = webhookSrc.indexOf('Webhook payment verification failed');
  const transitionIdx = webhookSrc.indexOf('transitionOrderToPaid(');
  const deductIdx = webhookSrc.indexOf('deductVariantStock(');

  assert.ok(validateIdx > 0, 'Webhook must call validateWebhookPaymentDetails');
  assert.ok(rejectReturnIdx > validateIdx, 'Webhook must reject invalid payment details');
  assert.ok(transitionIdx > rejectReturnIdx, 'Payment mismatch must not mark order PAID');
  assert.ok(deductIdx > transitionIdx, 'Payment mismatch must not deduct inventory');
});

test('Vercel-compatible 4MB upload limit rejects oversized files and allows valid uploads <= 4MB', () => {
  const MAX_4MB = 4 * 1024 * 1024;

  const oversized = validateUploadedImageBytes({
    bytes: VALID_PNG,
    fileName: 'oversized.png',
    mimeType: 'image/png',
    declaredSize: MAX_4MB + 1,
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: MAX_4MB,
  });
  assert.equal(oversized.valid, false);
  assert.match(oversized.error || '', /4MB/i);

  const validWithinLimit = validateUploadedImageBytes({
    bytes: VALID_PNG,
    fileName: 'design.png',
    mimeType: 'image/png',
    declaredSize: MAX_4MB,
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: MAX_4MB,
  });
  assert.equal(validWithinLimit.valid, true);
  assert.equal(validWithinLimit.extension, 'png');
});

test('Frontend upload components enforce 4MB limit with friendly errors', () => {
  const customDesignPage = readSource('app/custom-design/page.tsx');
  assert.match(customDesignPage, /4\s*\*\s*1024\s*\*\s*1024/);
  assert.match(customDesignPage, /up to 4MB/);

  const adminProductsPage = readSource('app/admin/products/page.tsx');
  assert.match(adminProductsPage, /4\s*\*\s*1024\s*\*\s*1024/);
  assert.match(adminProductsPage, /4 MB per-batch upload limit/);
});
