'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  DollarSign,
  ShoppingBag,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Truck,
  CreditCard,
  Banknote,
  RefreshCw,
  ArrowRight,
  Activity,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import type { Order, AdminAuditLog, FulfilmentStatus } from '@/types';
import {
  AdminPageHeader,
  AdminCard,
  AdminTable,
  StatusBadge,
  LoadingState,
  ErrorState,
} from '@/components/admin/AdminUI';
import { FULFILMENT_STATUS_LABELS } from '@/lib/orders/tracking-lifecycle';

interface AnalyticsPayload {
  kpis: {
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
  };
  statusDistribution: Record<FulfilmentStatus, number>;
  paymentDistribution: { COD: number; ONLINE: number };
  timeSeries: Array<{ date: string; revenuePaise: number; orders: number }>;
  topProducts: Array<{ productId: string; name: string; unitsSold: number; revenuePaise: number }>;
  recentOrders: Order[];
  failedDeliveryAlerts: Order[];
  pendingCodAlerts: Order[];
  attentionOrders: Order[];
  latestActivity: AdminAuditLog[];
}

const PRESETS = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
  { value: 'custom', label: 'Custom' },
] as const;

export default function AdminDashboardPage() {
  const router = useRouter();
  const [preset, setPreset] = useState<string>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    try {
      setError(null);
      const params = new URLSearchParams({ preset });
      if (preset === 'custom') {
        if (customFrom) params.set('from', customFrom);
        if (customTo) params.set('to', customTo);
      }
      const res = await fetch(`/api/admin/analytics?${params.toString()}`);
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load dashboard analytics');
      }
      setData(json.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [preset, customFrom, customTo, router]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) return <LoadingState label="Loading executive metrics..." />;
  if (error && !data) return <ErrorState message={error} onRetry={loadAnalytics} />;

  const kpis = data?.kpis;
  const timeSeries = data?.timeSeries || [];
  const maxRevenue = Math.max(1, ...timeSeries.map((p) => p.revenuePaise));
  const maxOrders = Math.max(1, ...timeSeries.map((p) => p.orders));
  const statusEntries = Object.entries(data?.statusDistribution || {}) as Array<[FulfilmentStatus, number]>;
  const totalStatusOrders = Math.max(
    1,
    statusEntries.reduce((sum, [, count]) => sum + count, 0)
  );
  const totalPayments = Math.max(
    1,
    (data?.paymentDistribution.COD || 0) + (data?.paymentDistribution.ONLINE || 0)
  );
  const onlinePct = Math.round(((data?.paymentDistribution.ONLINE || 0) / totalPayments) * 100);
  const codPct = Math.round(((data?.paymentDistribution.COD || 0) / totalPayments) * 100);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Executive Overview"
        title="Store Performance"
        description="Real-time revenue, fulfilment, and operational health across LYVEN."
        actions={
          <>
            <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-neutral-200 rounded-xl p-1">
              {PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setPreset(p.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    preset === p.value
                      ? 'bg-[#0B0B0D] text-[#FAF8F3]'
                      : 'text-neutral-600 hover:text-[#0B0B0D]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setRefreshing(true);
                loadAnalytics();
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-medium text-[#0B0B0D] hover:border-[#0B0B0D] transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </>
        }
      />

      {preset === 'custom' && (
        <AdminCard className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
            />
          </div>
        </AdminCard>
      )}

      {/* 9 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <AdminCard>
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[11px] uppercase tracking-wider font-medium">Total Revenue (Collected)</span>
            <DollarSign className="w-4 h-4 text-[#8E6F32]" />
          </div>
          <p className="text-2xl font-serif font-semibold text-[#0B0B0D]">
            {formatINR(kpis?.totalRevenuePaise || 0)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">Excludes unpaid, cancelled &amp; refunded orders</p>
        </AdminCard>

        <AdminCard>
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[11px] uppercase tracking-wider font-medium">Total Orders</span>
            <ShoppingBag className="w-4 h-4 text-[#0B0B0D]" />
          </div>
          <p className="text-2xl font-serif font-semibold text-[#0B0B0D]">{kpis?.totalOrders || 0}</p>
          <p className="text-[11px] text-neutral-500 mt-1">
            {kpis?.paidOrders || 0} Paid &bull; {kpis?.pendingPayments || 0} Pending Payment
          </p>
        </AdminCard>

        <AdminCard>
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[11px] uppercase tracking-wider font-medium">In Fulfilment</span>
            <Clock className="w-4 h-4 text-[#8E6F32]" />
          </div>
          <p className="text-2xl font-serif font-semibold text-[#0B0B0D]">{kpis?.inFulfilmentOrders || 0}</p>
          <p className="text-[11px] text-neutral-500 mt-1">Confirmed + Processing + Ready for Dispatch</p>
        </AdminCard>

        <AdminCard>
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[11px] uppercase tracking-wider font-medium">Paid Orders</span>
            <CreditCard className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-serif font-semibold text-[#0B0B0D]">{kpis?.paidOrders || 0}</p>
          <p className="text-[11px] text-neutral-500 mt-1">Online Orders: {kpis?.onlineOrders || 0}</p>
        </AdminCard>

        <AdminCard>
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[11px] uppercase tracking-wider font-medium">Pending Payments &amp; COD</span>
            <Banknote className="w-4 h-4 text-amber-700" />
          </div>
          <p className="text-2xl font-serif font-semibold text-[#0B0B0D]">
            {formatINR(kpis?.pendingCodPaise || 0)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            {kpis?.pendingPayments || 0} Pending &bull; {kpis?.codOrders || 0} COD Orders
          </p>
        </AdminCard>

        <AdminCard>
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[11px] uppercase tracking-wider font-medium">Delivered vs Exceptions</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-serif font-semibold text-[#0B0B0D]">
            {kpis?.deliveredOrders || 0}{' '}
            <span className="text-sm font-sans font-normal text-neutral-500">
              / {kpis?.cancelledReturnedOrders || 0} Cancelled or Returned
            </span>
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">Completed deliveries in selected range</p>
        </AdminCard>
      </div>

      {/* Alerts Row */}
      {((data?.failedDeliveryAlerts.length || 0) > 0 || (data?.pendingCodAlerts.length || 0) > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.failedDeliveryAlerts.length || 0) > 0 && (
            <AdminCard className="border-red-200 bg-red-50/40">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-red-800">
                  <AlertTriangle className="w-4 h-4" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider">Failed Delivery Alerts</h2>
                </div>
                <Link href="/admin/orders?fulfilmentStatus=FAILED_DELIVERY" className="text-xs underline text-red-800">
                  Review
                </Link>
              </div>
              <div className="space-y-2">
                {data?.failedDeliveryAlerts.map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-lg border border-red-100">
                    <span className="font-mono font-medium">{o.orderRef}</span>
                    <span className="text-neutral-600">{o.customer.fullName}</span>
                    <span className="font-medium">{formatINR(o.totalPaise)}</span>
                  </div>
                ))}
              </div>
            </AdminCard>
          )}

          {(data?.pendingCodAlerts.length || 0) > 0 && (
            <AdminCard className="border-amber-200 bg-amber-50/40">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-amber-900">
                  <Truck className="w-4 h-4" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider">Delivered COD Awaiting Settlement</h2>
                </div>
                <Link href="/admin/orders" className="text-xs underline text-amber-900">
                  Settle
                </Link>
              </div>
              <div className="space-y-2">
                {data?.pendingCodAlerts.map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-lg border border-amber-100">
                    <span className="font-mono font-medium">{o.orderRef}</span>
                    <span className="text-neutral-600">{o.customer.fullName}</span>
                    <span className="font-medium">{formatINR(o.totalPaise)}</span>
                  </div>
                ))}
              </div>
            </AdminCard>
          )}
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Revenue Over Time */}
        <AdminCard>
          <h2 className="text-sm font-semibold text-[#0B0B0D]">Revenue Over Time</h2>
          <p className="text-xs text-neutral-500 mb-4">Daily collected revenue in selected range</p>
          {timeSeries.length === 0 ? (
            <p className="text-xs text-neutral-400 py-10 text-center">No orders recorded in this period.</p>
          ) : (
            <div className="flex items-end gap-1.5 h-40 pt-4">
              {timeSeries.slice(-14).map((pt) => {
                const hPct = Math.max(6, Math.round((pt.revenuePaise / maxRevenue) * 100));
                return (
                  <div key={pt.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                    <div
                      title={`${pt.date}: ${formatINR(pt.revenuePaise)}`}
                      className="w-full bg-[#0B0B0D] hover:bg-[#C9A45C] transition-colors rounded-t-md"
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="text-[9px] text-neutral-400 truncate w-full text-center">
                      {pt.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </AdminCard>

        {/* 2. Orders Over Time */}
        <AdminCard>
          <h2 className="text-sm font-semibold text-[#0B0B0D]">Orders Over Time</h2>
          <p className="text-xs text-neutral-500 mb-4">Daily order volume</p>
          {timeSeries.length === 0 ? (
            <p className="text-xs text-neutral-400 py-10 text-center">No orders recorded in this period.</p>
          ) : (
            <div className="flex items-end gap-1.5 h-40 pt-4">
              {timeSeries.slice(-14).map((pt) => {
                const hPct = Math.max(8, Math.round((pt.orders / maxOrders) * 100));
                return (
                  <div key={pt.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                    <div
                      title={`${pt.date}: ${pt.orders} orders`}
                      className="w-full bg-[#C9A45C] hover:bg-[#0B0B0D] transition-colors rounded-t-md"
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="text-[9px] text-neutral-400 truncate w-full text-center">
                      {pt.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </AdminCard>

        {/* 3. Order Status Distribution */}
        <AdminCard>
          <h2 className="text-sm font-semibold text-[#0B0B0D]">Order Status Distribution</h2>
          <p className="text-xs text-neutral-500 mb-4">Breakdown across all 9 fulfilment stages</p>
          <div className="space-y-2.5">
            {statusEntries.map(([status, count]) => {
              const pct = Math.round((count / totalStatusOrders) * 100);
              return (
                <div key={status} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-700">{FULFILMENT_STATUS_LABELS[status]}</span>
                    <span className="font-mono font-medium text-[#0B0B0D]">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#FAF8F3] rounded-full overflow-hidden border border-neutral-200/70">
                    <div
                      className="h-full bg-[#0B0B0D] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </AdminCard>

        {/* 4 & 5. Payment Distribution + Top Selling Products */}
        <div className="space-y-6">
          <AdminCard>
            <h2 className="text-sm font-semibold text-[#0B0B0D]">Payment Method Distribution</h2>
            <p className="text-xs text-neutral-500 mb-4">Online (Razorpay) vs Cash on Delivery</p>
            <div className="h-3 rounded-full overflow-hidden flex bg-[#FAF8F3] border border-neutral-200 mb-3">
              <div className="bg-[#0B0B0D]" style={{ width: `${onlinePct}%` }} />
              <div className="bg-[#C9A45C]" style={{ width: `${codPct}%` }} />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0B0B0D]" />
                Online ({data?.paymentDistribution.ONLINE || 0} &bull; {onlinePct}%)
              </span>
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C9A45C]" />
                COD ({data?.paymentDistribution.COD || 0} &bull; {codPct}%)
              </span>
            </div>
          </AdminCard>

          <AdminCard>
            <h2 className="text-sm font-semibold text-[#0B0B0D]">Top-Selling Products</h2>
            <p className="text-xs text-neutral-500 mb-3">By revenue in selected period</p>
            {(data?.topProducts.length || 0) === 0 ? (
              <p className="text-xs text-neutral-400 py-4">No product sales recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data?.topProducts.map((p) => (
                  <div key={p.productId} className="flex items-center justify-between text-xs border-b border-neutral-100 pb-2 last:border-0 last:pb-0">
                    <div className="min-w-0 pr-3">
                      <p className="font-medium text-[#0B0B0D] truncate">{p.name}</p>
                      <p className="text-[11px] text-neutral-500">{p.unitsSold} units sold</p>
                    </div>
                    <span className="font-mono font-semibold text-[#0B0B0D] shrink-0">
                      {formatINR(p.revenuePaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      </div>

      {/* Recent Orders & Latest Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <AdminTable className="lg:col-span-2">
          <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between bg-[#FAF8F3]">
            <div>
              <h2 className="text-sm font-semibold text-[#0B0B0D]">Recent Orders</h2>
              <p className="text-[11px] text-neutral-500">Latest incoming customer orders</p>
            </div>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0B0B0D] hover:text-[#8E6F32]"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Total</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(data?.recentOrders.length || 0) === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-neutral-400">
                    No orders found.
                  </td>
                </tr>
              ) : (
                data?.recentOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-[#FAF8F3]/60">
                    <td className="py-3 px-4 font-mono font-medium text-[#0B0B0D]">{order.orderRef}</td>
                    <td className="py-3 px-4 text-neutral-700">{order.customer.fullName}</td>
                    <td className="py-3 px-4 font-mono font-medium">{formatINR(order.totalPaise)}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={order.fulfilmentStatus} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminTable>

        <AdminCard>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#8E6F32]" />
              <h2 className="text-sm font-semibold text-[#0B0B0D]">Latest Activity</h2>
            </div>
            <Link href="/admin/activity" className="text-xs text-[#8E6F32] hover:underline">
              All Logs
            </Link>
          </div>
          {(data?.latestActivity.length || 0) === 0 ? (
            <p className="text-xs text-neutral-400 py-6 text-center">No recent audit events recorded.</p>
          ) : (
            <div className="space-y-3">
              {data?.latestActivity.map((log) => (
                <div key={log.id} className="text-xs border-b border-neutral-100 pb-2.5 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#0B0B0D]">{log.actionType.replace(/_/g, ' ')}</span>
                    <span className="text-[10px] text-neutral-400">
                      {new Date(log.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  {log.entityId && <p className="text-[11px] font-mono text-neutral-500 mt-0.5">{log.entityId}</p>}
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>

      {/* Quick Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { title: 'Orders & Fulfilment', desc: 'Manage 9-status tracking, AWB & refunds', href: '/admin/orders' },
          { title: 'Product Catalogue', desc: 'Manage products, featured items & images', href: '/admin/products' },
          { title: 'Customer Directory', desc: 'View repeat buyers & lifetime value', href: '/admin/customers' },
          { title: 'Custom Enquiries', desc: 'Review artwork & custom studio requests', href: '/admin/enquiries' },
        ].map((q) => (
          <Link
            key={q.href}
            href={q.href}
            className="bg-white border border-neutral-200 rounded-2xl p-4 hover:border-[#0B0B0D] transition-colors flex items-center justify-between gap-3 group"
          >
            <div>
              <h3 className="text-xs font-semibold text-[#0B0B0D]">{q.title}</h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">{q.desc}</p>
            </div>
            <ArrowRight className="w-4 h-4 text-neutral-400 group-hover:text-[#0B0B0D] shrink-0" />
          </Link>
        ))}
      </div>
    </div>
  );
}
