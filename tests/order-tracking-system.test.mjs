import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_FULFILMENT_STATUSES,
  NORMAL_TRACKING_STAGES,
  EXCEPTIONAL_FULFILMENT_STATUSES,
  FULFILMENT_STATUS_LABELS,
  FULFILMENT_STATUS_DESCRIPTIONS,
  ALLOWED_FULFILMENT_TRANSITIONS,
  isValidFulfilmentStatus,
  validateStatusTransition,
  validateTrackingUrl,
  buildCustomerTrackingHistory,
} from '../lib/orders/tracking-lifecycle.ts';

const ROOT = process.cwd();

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Order Tracking Lifecycle & Validation (Phase A & B)', () => {
  it('defines all 9 canonical fulfilment statuses, labels, and descriptions', () => {
    assert.deepEqual(ALL_FULFILMENT_STATUSES, [
      'CONFIRMED',
      'PROCESSING',
      'READY_FOR_DISPATCH',
      'SHIPPED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
      'FAILED_DELIVERY',
      'RETURNED',
    ]);
    assert.equal(NORMAL_TRACKING_STAGES.length, 6);
    assert.deepEqual(EXCEPTIONAL_FULFILMENT_STATUSES, [
      'CANCELLED',
      'FAILED_DELIVERY',
      'RETURNED',
    ]);

    for (const status of ALL_FULFILMENT_STATUSES) {
      assert.equal(isValidFulfilmentStatus(status), true);
      assert.ok(FULFILMENT_STATUS_LABELS[status]?.length > 0, `Missing label for ${status}`);
      assert.ok(FULFILMENT_STATUS_DESCRIPTIONS[status]?.length > 0, `Missing description for ${status}`);
      assert.ok(Array.isArray(ALLOWED_FULFILMENT_TRANSITIONS[status]), `Missing transitions for ${status}`);
    }
    assert.equal(isValidFulfilmentStatus('INVALID_STATUS'), false);
    assert.equal(isValidFulfilmentStatus(null), false);
  });

  it('allows valid forward progression and recovery transitions', () => {
    const validPairs = [
      ['CONFIRMED', 'PROCESSING'],
      ['CONFIRMED', 'CANCELLED'],
      ['PROCESSING', 'READY_FOR_DISPATCH'],
      ['PROCESSING', 'CANCELLED'],
      ['READY_FOR_DISPATCH', 'SHIPPED'],
      ['READY_FOR_DISPATCH', 'CANCELLED'],
      ['SHIPPED', 'OUT_FOR_DELIVERY'],
      ['SHIPPED', 'FAILED_DELIVERY'],
      ['SHIPPED', 'RETURNED'],
      ['OUT_FOR_DELIVERY', 'DELIVERED'],
      ['OUT_FOR_DELIVERY', 'FAILED_DELIVERY'],
      ['OUT_FOR_DELIVERY', 'RETURNED'],
      ['FAILED_DELIVERY', 'OUT_FOR_DELIVERY'],
      ['FAILED_DELIVERY', 'RETURNED'],
    ];

    for (const [from, to] of validPairs) {
      const res = validateStatusTransition(from, to);
      assert.equal(res.valid, true, `Expected ${from} -> ${to} to be valid: ${res.error}`);
    }
  });

  it('blocks invalid transitions and terminal states without deliberate override', () => {
    const blockedPairs = [
      ['DELIVERED', 'SHIPPED'],
      ['DELIVERED', 'CANCELLED'],
      ['CANCELLED', 'CONFIRMED'],
      ['CANCELLED', 'SHIPPED'],
      ['RETURNED', 'DELIVERED'],
      ['CONFIRMED', 'DELIVERED'],
      ['SHIPPED', 'CANCELLED'],
      ['SHIPPED', 'PROCESSING'],
    ];

    for (const [from, to] of blockedPairs) {
      const res = validateStatusTransition(from, to);
      assert.equal(res.valid, false, `Expected ${from} -> ${to} to be blocked`);
      assert.ok(res.error && res.error.length > 0);
    }

    // Same status is a valid no-op
    const same = validateStatusTransition('PROCESSING', 'PROCESSING');
    assert.equal(same.valid, true);
    assert.equal(same.noChange, true);

    // Override without sufficient reason fails
    const shortReason = validateStatusTransition('DELIVERED', 'RETURNED', {
      allowCorrectionOverride: true,
      correctionReason: 'oops',
    });
    assert.equal(shortReason.valid, false);

    // Override with >= 5 char reason succeeds and marks isOverride
    const validOverride = validateStatusTransition('DELIVERED', 'RETURNED', {
      allowCorrectionOverride: true,
      correctionReason: 'Customer returned item via courier RMA #441',
    });
    assert.equal(validOverride.valid, true);
    assert.equal(validOverride.isOverride, true);
  });

  it('validates trackingUrl to allow only http/https or empty', () => {
    assert.deepEqual(validateTrackingUrl(''), { valid: true, normalized: '' });
    assert.deepEqual(validateTrackingUrl(undefined), { valid: true, normalized: undefined });
    assert.deepEqual(validateTrackingUrl('  https://track.bluedart.com/123  '), {
      valid: true,
      normalized: 'https://track.bluedart.com/123',
    });
    assert.deepEqual(validateTrackingUrl('http://example.com/track?id=1'), {
      valid: true,
      normalized: 'http://example.com/track?id=1',
    });

    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://files.example.com', 'not-a-url']) {
      const res = validateTrackingUrl(bad);
      assert.equal(res.valid, false, `Expected "${bad}" to be rejected`);
    }
  });

  it('builds sanitized customer tracking history excluding PAYMENT events and internal notes', () => {
    const history = buildCustomerTrackingHistory(
      {
        fulfilmentStatus: 'SHIPPED',
        createdAt: '2026-11-28T10:00:00.000Z',
        dispatchedAt: '2026-11-29T09:30:00.000Z',
        trackingNote: 'Handed over to BlueDart hub',
      },
      [
        {
          id: 'h1',
          changeType: 'PAYMENT',
          previousStatus: 'PENDING',
          newStatus: 'PAID',
          notes: 'Razorpay signature verified - internal',
          trackingNote: 'Should not appear because changeType is PAYMENT',
          createdAt: '2026-11-28T10:00:05.000Z',
        },
        {
          id: 'h2',
          changeType: 'FULFILMENT',
          previousStatus: 'CONFIRMED',
          newStatus: 'PROCESSING',
          notes: 'INTERNAL: packed by staff #4',
          trackingNote: 'Order packed and quality checked',
          createdAt: '2026-11-28T15:00:00.000Z',
        },
        {
          id: 'h3',
          changeType: 'FULFILMENT',
          previousStatus: 'PROCESSING',
          newStatus: 'SHIPPED',
          notes: 'INTERNAL: AWB manually entered',
          trackingNote: 'Dispatched from Mumbai studio',
          createdAt: '2026-11-29T09:30:00.000Z',
        },
      ]
    );

    // Should exclude PAYMENT h1 and include PROCESSING + SHIPPED
    assert.equal(history.some((e) => e.status === 'PAID'), false);
    assert.equal(history.some((e) => e.status === 'PROCESSING'), true);
    const shippedEvent = history.find((e) => e.status === 'SHIPPED');
    assert.ok(shippedEvent);
    assert.equal(shippedEvent.trackingNote, 'Dispatched from Mumbai studio');
    assert.equal(shippedEvent.timestamp, '2026-11-29T09:30:00.000Z');

    // Ensure internal notes never leak into serialized history
    const serialized = JSON.stringify(history);
    assert.equal(serialized.includes('INTERNAL:'), false);
    assert.equal(serialized.includes('Razorpay signature'), false);
  });
});

describe('Migration, APIs, Repository & UI Security/Design Invariants', () => {
  it('defines the Supabase migration for 9 statuses, timestamps, and tracking_note', () => {
    const sql = readProjectFile('supabase/migrations/20261130_order_tracking_upgrade.sql');
    for (const status of ALL_FULFILMENT_STATUSES) {
      assert.ok(sql.includes(`'${status}'`), `Migration missing status ${status}`);
    }
    assert.ok(sql.includes('dispatched_at'));
    assert.ok(sql.includes('delivered_at'));
    assert.ok(sql.includes('tracking_note'));
    assert.ok(sql.includes('order_status_history'));
  });

  it('lookup API exposes sanitized tracking fields and never leaks internal notes or PII', () => {
    const route = readProjectFile('app/api/orders/lookup/route.ts');
    assert.ok(route.includes('buildCustomerTrackingHistory'));
    assert.ok(route.includes('trackingHistory'));
    assert.ok(route.includes('trackingNote'));
    assert.ok(route.includes('dispatchedAt'));
    assert.ok(route.includes('deliveredAt'));
    // Must not return order.notes in customer lookup JSON
    assert.equal(/\bnotes\s*:\s*order\.notes\b/.test(route), false);
  });

  it('admin orders API enforces transition and trackingUrl validation', () => {
    const route = readProjectFile('app/api/admin/orders/route.ts');
    assert.ok(route.includes('validateStatusTransition'));
    assert.ok(route.includes('validateTrackingUrl'));
    assert.ok(route.includes('allowCorrectionOverride'));
    assert.ok(route.includes('correctionReason'));
  });

  it('repository records auto timestamps for SHIPPED and DELIVERED without overwriting', () => {
    const repo = readProjectFile('lib/db/repository.ts');
    assert.ok(repo.includes('validateStatusTransition'));
    assert.ok(repo.includes('validateTrackingUrl'));
    assert.ok(repo.includes('getOrderStatusHistory'));
    assert.ok(repo.includes('!existing.dispatchedAt'));
    assert.ok(repo.includes('!existing.deliveredAt'));
    assert.ok(repo.includes('trackingNote'));
  });

  it('customer tracking page supports 6 stages, exceptional outcomes, AWB copy, invoice, and preserves LYVEN palette (no burgundy)', () => {
    const trackPage = readProjectFile('app/track/page.tsx');
    assert.ok(trackPage.includes('NORMAL_TRACKING_STAGES'));
    assert.ok(trackPage.includes('EXCEPTIONAL_FULFILMENT_STATUSES'));
    assert.ok(trackPage.includes('TaxInvoiceModal'));
    assert.ok(trackPage.includes('trackingHistory'));
    assert.ok(trackPage.includes('handleCopyAwb'));
    // Strict brand check: no burgundy (#5C1124 or bg-rose / burgundy)
    assert.equal(trackPage.toLowerCase().includes('#5c1124'), false);
    assert.equal(trackPage.toLowerCase().includes('burgundy'), false);
  });
});
