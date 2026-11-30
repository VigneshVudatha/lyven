export type FulfilmentStatus =
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'READY_FOR_DISPATCH'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'FAILED_DELIVERY'
  | 'RETURNED';

export const ALL_FULFILMENT_STATUSES: FulfilmentStatus[] = [
  'CONFIRMED',
  'PROCESSING',
  'READY_FOR_DISPATCH',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'FAILED_DELIVERY',
  'RETURNED',
];

export const NORMAL_TRACKING_STAGES: FulfilmentStatus[] = [
  'CONFIRMED',
  'PROCESSING',
  'READY_FOR_DISPATCH',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export const EXCEPTIONAL_FULFILMENT_STATUSES: FulfilmentStatus[] = [
  'CANCELLED',
  'FAILED_DELIVERY',
  'RETURNED',
];

export const FULFILMENT_STATUS_LABELS: Record<FulfilmentStatus, string> = {
  CONFIRMED: 'Order Confirmed',
  PROCESSING: 'Processing',
  READY_FOR_DISPATCH: 'Ready for Dispatch',
  SHIPPED: 'Shipped / In Transit',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  FAILED_DELIVERY: 'Failed Delivery',
  RETURNED: 'Returned',
};

export const FULFILMENT_STATUS_DESCRIPTIONS: Record<FulfilmentStatus, string> = {
  CONFIRMED: 'Order successfully received.',
  PROCESSING: 'Your order is being prepared.',
  READY_FOR_DISPATCH: 'Your package is prepared and awaiting courier handover.',
  SHIPPED: 'Your package has been handed over to the courier.',
  OUT_FOR_DELIVERY: 'Your package is with the delivery agent.',
  DELIVERED: 'Your order has been successfully delivered.',
  CANCELLED: 'Your order has been cancelled.',
  FAILED_DELIVERY: 'A delivery attempt was unsuccessful. Further delivery action is required.',
  RETURNED: 'Your package has been returned to the sender.',
};

export const ALLOWED_FULFILMENT_TRANSITIONS: Record<FulfilmentStatus, FulfilmentStatus[]> = {
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['READY_FOR_DISPATCH', 'CANCELLED'],
  READY_FOR_DISPATCH: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'FAILED_DELIVERY', 'RETURNED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED_DELIVERY', 'RETURNED'],
  FAILED_DELIVERY: ['OUT_FOR_DELIVERY', 'RETURNED'],
  DELIVERED: [],
  CANCELLED: [],
  RETURNED: [],
};

export function isValidFulfilmentStatus(value: unknown): value is FulfilmentStatus {
  return typeof value === 'string' && ALL_FULFILMENT_STATUSES.includes(value as FulfilmentStatus);
}

export function validateStatusTransition(
  fromStatus: FulfilmentStatus,
  toStatus: FulfilmentStatus,
  options?: { allowCorrectionOverride?: boolean; correctionReason?: string }
): { valid: boolean; noChange?: boolean; isOverride?: boolean; error?: string } {
  if (!isValidFulfilmentStatus(toStatus)) {
    return { valid: false, error: `Invalid fulfilment status: ${String(toStatus)}` };
  }

  if (fromStatus === toStatus) {
    return { valid: true, noChange: true };
  }

  const allowedNext = ALLOWED_FULFILMENT_TRANSITIONS[fromStatus] || [];
  if (allowedNext.includes(toStatus)) {
    return { valid: true };
  }

  if (options?.allowCorrectionOverride) {
    const reason = (options.correctionReason || '').trim();
    if (reason.length < 5) {
      return {
        valid: false,
        error: 'A deliberate correction reason (at least 5 characters) is required to override status transition rules.',
      };
    }
    return { valid: true, isOverride: true };
  }

  const allowedLabels =
    allowedNext.length > 0
      ? allowedNext.map((s) => `${s} (${FULFILMENT_STATUS_LABELS[s]})`).join(', ')
      : 'None (terminal state)';

  return {
    valid: false,
    error: `Invalid status transition from ${fromStatus} to ${toStatus}. Allowed next statuses: ${allowedLabels}.`,
  };
}

export function validateTrackingUrl(
  rawUrl: unknown
): { valid: boolean; normalized?: string; error?: string } {
  if (rawUrl === undefined || rawUrl === null) {
    return { valid: true, normalized: undefined };
  }
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'Tracking URL must be a string' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error: 'Tracking URL must use http:// or https://',
      };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, error: 'Tracking URL is malformed' };
  }
}

export interface RawStatusHistoryRecord {
  id?: string;
  orderId?: string;
  previousStatus?: string | null;
  newStatus: string;
  changeType: string;
  notes?: string;
  trackingNote?: string;
  changedBy?: string;
  createdAt: string;
}

export interface CustomerTrackingEvent {
  status: FulfilmentStatus;
  title: string;
  description: string;
  timestamp: string;
  trackingNote?: string;
}

/**
 * Build a sanitized customer-visible tracking timeline from fulfilment history.
 * Strictly excludes internal admin notes, payment history, and admin identifiers.
 */
export function buildCustomerTrackingHistory(
  order: {
    fulfilmentStatus: FulfilmentStatus;
    createdAt: string;
    dispatchedAt?: string;
    deliveredAt?: string;
    trackingNote?: string;
  },
  rawHistory: RawStatusHistoryRecord[] = []
): CustomerTrackingEvent[] {
  const fulfilmentRecords = rawHistory
    .filter(
      (entry) =>
        entry.changeType === 'FULFILMENT' && isValidFulfilmentStatus(entry.newStatus)
    )
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const events: CustomerTrackingEvent[] = fulfilmentRecords.map((entry) => {
    const status = entry.newStatus as FulfilmentStatus;
    return {
      status,
      title: FULFILMENT_STATUS_LABELS[status],
      description: FULFILMENT_STATUS_DESCRIPTIONS[status],
      timestamp: entry.createdAt,
      trackingNote: entry.trackingNote?.trim() ? entry.trackingNote.trim() : undefined,
    };
  });

  // Ensure initial CONFIRMED event exists when history table has no prior rows (e.g. legacy/memory orders)
  if (events.length === 0) {
    events.push({
      status: 'CONFIRMED',
      title: FULFILMENT_STATUS_LABELS.CONFIRMED,
      description: FULFILMENT_STATUS_DESCRIPTIONS.CONFIRMED,
      timestamp: order.createdAt,
    });

    if (order.fulfilmentStatus !== 'CONFIRMED') {
      const fallbackTs =
        order.fulfilmentStatus === 'DELIVERED' && order.deliveredAt
          ? order.deliveredAt
          : order.fulfilmentStatus === 'SHIPPED' && order.dispatchedAt
          ? order.dispatchedAt
          : order.createdAt;
      events.push({
        status: order.fulfilmentStatus,
        title: FULFILMENT_STATUS_LABELS[order.fulfilmentStatus],
        description: FULFILMENT_STATUS_DESCRIPTIONS[order.fulfilmentStatus],
        timestamp: fallbackTs,
        trackingNote: order.trackingNote?.trim() ? order.trackingNote.trim() : undefined,
      });
    }
  } else {
    // Attach order-level trackingNote to the latest matching status event if not already set
    const latest = events[events.length - 1];
    if (latest && !latest.trackingNote && order.trackingNote?.trim()) {
      latest.trackingNote = order.trackingNote.trim();
    }
  }

  return events;
}
