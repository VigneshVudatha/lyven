import type {
  CustomDesignEnquiryStatus,
  CustomerSummary,
  FulfilmentStatus,
  Order,
} from '../../types/index.ts';

// ─── Date Range Filtering ─────────────────────────────────────────

export type DatePreset = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom';

export function resolveDateBounds(
  preset: DatePreset,
  customFrom?: string,
  customTo?: string,
  nowDate: Date = new Date()
): { fromMs: number | null; toMs: number | null } {
  const endOfToday = new Date(nowDate);
  endOfToday.setHours(23, 59, 59, 999);

  if (preset === 'all') return { fromMs: null, toMs: null };
  if (preset === 'today') {
    const start = new Date(nowDate);
    start.setHours(0, 0, 0, 0);
    return { fromMs: start.getTime(), toMs: endOfToday.getTime() };
  }
  if (preset === '7d' || preset === '30d' || preset === '90d') {
    const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
    const start = new Date(nowDate);
    start.setDate(start.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);
    return { fromMs: start.getTime(), toMs: endOfToday.getTime() };
  }
  const fromMs = customFrom ? new Date(`${customFrom}T00:00:00.000Z`).getTime() : null;
  const toMs = customTo ? new Date(`${customTo}T23:59:59.999Z`).getTime() : null;
  return {
    fromMs: fromMs && Number.isFinite(fromMs) ? fromMs : null,
    toMs: toMs && Number.isFinite(toMs) ? toMs : null,
  };
}

export function filterOrdersByDateRange(
  orders: Order[],
  fromMs: number | null,
  toMs: number | null
): Order[] {
  if (fromMs === null && toMs === null) return orders;
  return orders.filter((o) => {
    const t = new Date(o.createdAt).getTime();
    if (fromMs !== null && t < fromMs) return false;
    if (toMs !== null && t > toMs) return false;
    return true;
  });
}

// ─── Analytics & Reports ──────────────────────────────────────────

export function isCollectedRevenueOrder(order: Order): boolean {
  return (
    order.paymentStatus === 'PAID' &&
    order.fulfilmentStatus !== 'CANCELLED' &&
    order.fulfilmentStatus !== 'RETURNED'
  );
}

export interface AnalyticsKPIs {
  totalOrders: number;
  totalRevenuePaise: number;
  paidOrders: number;
  pendingPayments: number;
  codOrders: number;
  onlineOrders: number;
  inFulfilmentOrders: number;
  deliveredOrders: number;
  cancelledReturnedOrders: number;
  pendingCodPaise: number;
}

export interface TimeSeriesPoint {
  date: string;
  revenuePaise: number;
  orders: number;
}

export interface TopProductPoint {
  productId: string;
  name: string;
  unitsSold: number;
  revenuePaise: number;
}

export function computeDashboardAnalytics(
  allOrders: Order[],
  preset: DatePreset = '30d',
  customFrom?: string,
  customTo?: string,
  nowDate: Date = new Date()
) {
  const activeOrders = allOrders.filter((o) => !o.isArchived);
  const { fromMs, toMs } = resolveDateBounds(preset, customFrom, customTo, nowDate);
  const scoped = filterOrdersByDateRange(activeOrders, fromMs, toMs);

  const kpis: AnalyticsKPIs = {
    totalOrders: scoped.length,
    totalRevenuePaise: scoped
      .filter(isCollectedRevenueOrder)
      .reduce((sum, o) => sum + o.totalPaise, 0),
    paidOrders: scoped.filter((o) => o.paymentStatus === 'PAID').length,
    pendingPayments: scoped.filter((o) => o.paymentStatus === 'PENDING').length,
    codOrders: scoped.filter((o) => o.paymentMethod === 'COD').length,
    onlineOrders: scoped.filter((o) => o.paymentMethod === 'ONLINE').length,
    inFulfilmentOrders: scoped.filter(
      (o) =>
        o.fulfilmentStatus === 'CONFIRMED' ||
        o.fulfilmentStatus === 'PROCESSING' ||
        o.fulfilmentStatus === 'READY_FOR_DISPATCH'
    ).length,
    deliveredOrders: scoped.filter((o) => o.fulfilmentStatus === 'DELIVERED').length,
    cancelledReturnedOrders: scoped.filter(
      (o) => o.fulfilmentStatus === 'CANCELLED' || o.fulfilmentStatus === 'RETURNED'
    ).length,
    pendingCodPaise: scoped
      .filter(
        (o) =>
          o.paymentMethod === 'COD' &&
          o.paymentStatus === 'PENDING' &&
          o.fulfilmentStatus !== 'CANCELLED' &&
          o.fulfilmentStatus !== 'RETURNED'
      )
      .reduce((sum, o) => sum + o.totalPaise, 0),
  };

  const statusCounts: Record<FulfilmentStatus, number> = {
    CONFIRMED: 0,
    PROCESSING: 0,
    READY_FOR_DISPATCH: 0,
    SHIPPED: 0,
    OUT_FOR_DELIVERY: 0,
    DELIVERED: 0,
    CANCELLED: 0,
    FAILED_DELIVERY: 0,
    RETURNED: 0,
  };
  for (const o of scoped) {
    if (o.fulfilmentStatus in statusCounts) {
      statusCounts[o.fulfilmentStatus]++;
    }
  }

  const dailyMap = new Map<string, TimeSeriesPoint>();
  for (const o of scoped) {
    const day = o.createdAt.slice(0, 10);
    const existing = dailyMap.get(day) || { date: day, revenuePaise: 0, orders: 0 };
    existing.orders += 1;
    if (isCollectedRevenueOrder(o)) {
      existing.revenuePaise += o.totalPaise;
    }
    dailyMap.set(day, existing);
  }
  const timeSeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  const productMap = new Map<string, TopProductPoint>();
  for (const o of scoped) {
    if (o.fulfilmentStatus === 'CANCELLED' || o.fulfilmentStatus === 'RETURNED' || o.paymentStatus === 'FAILED') {
      continue;
    }
    for (const item of o.items) {
      const key = item.productId || item.name;
      const existing = productMap.get(key) || {
        productId: key,
        name: item.name,
        unitsSold: 0,
        revenuePaise: 0,
      };
      existing.unitsSold += item.quantity;
      existing.revenuePaise += item.totalPricePaise;
      productMap.set(key, existing);
    }
  }
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.revenuePaise - a.revenuePaise || b.unitsSold - a.unitsSold)
    .slice(0, 6);

  const failedDeliveryAlerts = activeOrders
    .filter((o) => o.fulfilmentStatus === 'FAILED_DELIVERY')
    .slice(0, 5);
  const pendingCodAlerts = activeOrders
    .filter(
      (o) =>
        o.paymentMethod === 'COD' &&
        o.paymentStatus === 'PENDING' &&
        o.fulfilmentStatus === 'DELIVERED'
    )
    .slice(0, 5);
  const attentionOrders = activeOrders
    .filter(
      (o) =>
        o.fulfilmentStatus === 'CONFIRMED' ||
        o.fulfilmentStatus === 'READY_FOR_DISPATCH' ||
        o.fulfilmentStatus === 'FAILED_DELIVERY'
    )
    .slice(0, 6);

  return {
    kpis,
    statusDistribution: statusCounts,
    paymentDistribution: {
      COD: kpis.codOrders,
      ONLINE: kpis.onlineOrders,
    },
    timeSeries,
    topProducts,
    recentOrders: activeOrders.slice(0, 6),
    failedDeliveryAlerts,
    pendingCodAlerts,
    attentionOrders,
  };
}

export function computeReportsSummary(
  allOrders: Order[],
  preset: DatePreset = '30d',
  customFrom?: string,
  customTo?: string,
  nowDate: Date = new Date()
) {
  const { fromMs, toMs } = resolveDateBounds(preset, customFrom, customTo, nowDate);
  const scoped = filterOrdersByDateRange(
    allOrders.filter((o) => !o.isArchived),
    fromMs,
    toMs
  );

  const nonCancelled = scoped.filter((o) => o.fulfilmentStatus !== 'CANCELLED' && o.paymentStatus !== 'FAILED');
  const grossSalesPaise = nonCancelled.reduce(
    (sum, o) => sum + o.subtotalPaise + o.deliveryChargePaise + o.taxPaise,
    0
  );

  const paidRevenuePaise = scoped
    .filter(isCollectedRevenueOrder)
    .reduce((sum, o) => sum + o.totalPaise, 0);
  const pendingCodPaise = scoped
    .filter(
      (o) =>
        o.paymentMethod === 'COD' &&
        o.paymentStatus === 'PENDING' &&
        o.fulfilmentStatus !== 'CANCELLED' &&
        o.fulfilmentStatus !== 'RETURNED'
    )
    .reduce((sum, o) => sum + o.totalPaise, 0);
  const netSalesPaise = scoped
    .filter((o) => o.fulfilmentStatus !== 'CANCELLED' && o.fulfilmentStatus !== 'RETURNED' && o.paymentStatus !== 'FAILED' && o.paymentStatus !== 'REFUNDED')
    .reduce((sum, o) => sum + o.totalPaise, 0);

  const onlinePaidPaise = scoped
    .filter((o) => o.paymentMethod === 'ONLINE' && isCollectedRevenueOrder(o))
    .reduce((sum, o) => sum + o.totalPaise, 0);
  const codPaidPaise = scoped
    .filter((o) => o.paymentMethod === 'COD' && isCollectedRevenueOrder(o))
    .reduce((sum, o) => sum + o.totalPaise, 0);

  // 5% GST inclusive breakdown for apparel (2.5% CGST + 2.5% SGST equivalent)
  const taxableValuePaise = Math.round(paidRevenuePaise / 1.05);
  const totalGstPaise = Math.max(0, paidRevenuePaise - taxableValuePaise);

  const productPerfMap = new Map<string, TopProductPoint>();
  for (const o of nonCancelled) {
    if (o.fulfilmentStatus === 'RETURNED' || o.paymentStatus === 'REFUNDED') continue;
    for (const item of o.items) {
      const key = item.productId || item.name;
      const cur = productPerfMap.get(key) || { productId: key, name: item.name, unitsSold: 0, revenuePaise: 0 };
      cur.unitsSold += item.quantity;
      cur.revenuePaise += item.totalPricePaise;
      productPerfMap.set(key, cur);
    }
  }

  return {
    totalOrders: scoped.length,
    grossSalesPaise,
    netSalesPaise,
    paidRevenuePaise,
    pendingCodPaise,
    onlinePaidPaise,
    codPaidPaise,
    taxableValuePaise,
    totalGstPaise,
    productPerformance: Array.from(productPerfMap.values()).sort((a, b) => b.revenuePaise - a.revenuePaise),
    orders: scoped,
  };
}

// ─── Customer CRM Aggregation ─────────────────────────────────────

export function computeCustomerDirectory(
  allOrders: Order[],
  options?: {
    search?: string;
    repeatOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
  }
) {
  const { fromMs, toMs } = resolveDateBounds(
    options?.dateFrom || options?.dateTo ? 'custom' : 'all',
    options?.dateFrom,
    options?.dateTo
  );
  const scoped = filterOrdersByDateRange(
    allOrders.filter((o) => !o.isArchived && !o.isTest),
    fromMs,
    toMs
  );

  const map = new Map<string, CustomerSummary>();
  for (const order of scoped) {
    const mobile = (order.customer.mobile || '').trim();
    const email = (order.customer.email || '').trim().toLowerCase();
    const key = mobile || email || order.userId || order.id;

    const existing = map.get(key);
    const countsForLtv =
      order.fulfilmentStatus !== 'CANCELLED' &&
      order.fulfilmentStatus !== 'RETURNED' &&
      order.paymentStatus !== 'FAILED' &&
      order.paymentStatus !== 'REFUNDED';

    if (!existing) {
      map.set(key, {
        customerKey: key,
        fullName: order.customer.fullName,
        mobile,
        email: order.customer.email,
        city: order.customer.city,
        state: order.customer.state,
        totalOrders: 1,
        validOrdersCount: countsForLtv ? 1 : 0,
        lifetimeValuePaise: countsForLtv ? order.totalPaise : 0,
        firstOrderDate: order.createdAt,
        lastOrderDate: order.createdAt,
        isRepeat: false,
      });
    } else {
      existing.totalOrders += 1;
      if (countsForLtv) {
        existing.validOrdersCount += 1;
        existing.lifetimeValuePaise += order.totalPaise;
      }
      if (new Date(order.createdAt).getTime() < new Date(existing.firstOrderDate).getTime()) {
        existing.firstOrderDate = order.createdAt;
      }
      if (new Date(order.createdAt).getTime() > new Date(existing.lastOrderDate).getTime()) {
        existing.lastOrderDate = order.createdAt;
        existing.fullName = order.customer.fullName;
        if (order.customer.email) existing.email = order.customer.email;
      }
      existing.isRepeat = existing.totalOrders > 1;
    }
  }

  let list = Array.from(map.values()).sort(
    (a, b) => b.lifetimeValuePaise - a.lifetimeValuePaise || b.totalOrders - a.totalOrders
  );

  if (options?.repeatOnly) {
    list = list.filter((c) => c.isRepeat);
  }

  if (options?.search?.trim()) {
    const q = options.search.trim().toLowerCase();
    list = list.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.mobile.includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
    );
  }

  const total = list.length;
  const page = Math.max(1, options?.page || 1);
  const limit = Math.min(100, Math.max(1, options?.limit || 20));
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const items = list.slice((page - 1) * limit, page * limit);

  return { items, total, page, limit, totalPages, allFiltered: list };
}

// ─── Custom Design Enquiry Transitions ────────────────────────────

export const ENQUIRY_ALLOWED_TRANSITIONS: Record<
  CustomDesignEnquiryStatus,
  CustomDesignEnquiryStatus[]
> = {
  NEW: ['IN_DISCUSSION', 'DESIGN_APPROVED', 'ARCHIVED'],
  IN_DISCUSSION: ['DESIGN_APPROVED', 'COMPLETED', 'ARCHIVED'],
  DESIGN_APPROVED: ['COMPLETED', 'IN_DISCUSSION', 'ARCHIVED'],
  COMPLETED: ['ARCHIVED'],
  ARCHIVED: ['NEW'],
};

export function validateEnquiryTransition(
  fromStatus: CustomDesignEnquiryStatus,
  toStatus: CustomDesignEnquiryStatus
): { valid: boolean; error?: string } {
  if (fromStatus === toStatus) return { valid: true };
  const allowed = ENQUIRY_ALLOWED_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    return {
      valid: false,
      error: `Invalid enquiry status transition from ${fromStatus} to ${toStatus}.`,
    };
  }
  return { valid: true };
}

// ─── Safe CSV Export ──────────────────────────────────────────────

export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return [headerLine, ...bodyLines].join('\r\n');
}
