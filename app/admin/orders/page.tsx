'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Download,
  RefreshCw,
  FileText,
  Archive,
  RotateCcw,
  Trash2,
  FlaskConical,
  Eye,
  ExternalLink,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import type { Order, FulfilmentStatus, PaymentStatus } from '@/types';
import {
  ALL_FULFILMENT_STATUSES,
  ALLOWED_FULFILMENT_TRANSITIONS,
  FULFILMENT_STATUS_LABELS,
  validateTrackingUrl,
} from '@/lib/orders/tracking-lifecycle';
import TaxInvoiceModal from '@/components/orders/TaxInvoiceModal';
import {
  AdminPageHeader,
  AdminCard,
  AdminTable,
  AdminModal,
  AdminConfirmDialog,
  AdminSearch,
  AdminFilter,
  AdminPagination,
  StatusBadge,
  LoadingState,
  EmptyState,
  ErrorState,
} from '@/components/admin/AdminUI';
import { useAdminToast } from '@/components/admin/AdminToast';

function toLocalDateTimeInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminOrdersPage() {
  const router = useRouter();
  const { showToast } = useAdminToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [fulfilmentFilter, setFulfilmentFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [archivedTab, setArchivedTab] = useState<'false' | 'true'>('false');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'totalPaise'>('createdAt');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Modals
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Order Edit State
  const [editStatus, setEditStatus] = useState<FulfilmentStatus>('CONFIRMED');
  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentStatus>('PENDING');
  const [editCourier, setEditCourier] = useState('');
  const [editTrackingId, setEditTrackingId] = useState('');
  const [editTrackingUrl, setEditTrackingUrl] = useState('');
  const [editTrackingNote, setEditTrackingNote] = useState('');
  const [editDispatchedAt, setEditDispatchedAt] = useState('');
  const [editDeliveredAt, setEditDeliveredAt] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const buildQuery = useCallback(
    (extra?: Record<string, string>) => {
      const p = new URLSearchParams({
        page: String(page),
        limit: '20',
        archived: archivedTab,
        fulfilmentStatus: fulfilmentFilter,
        paymentStatus: paymentFilter,
        paymentMethod: methodFilter,
        sortBy,
        sortDir,
      });
      if (search.trim()) p.set('search', search.trim());
      if (dateFrom) p.set('dateFrom', dateFrom);
      if (dateTo) p.set('dateTo', dateTo);
      if (extra) {
        Object.entries(extra).forEach(([k, v]) => p.set(k, v));
      }
      return p.toString();
    },
    [page, archivedTab, fulfilmentFilter, paymentFilter, methodFilter, sortBy, sortDir, search, dateFrom, dateTo]
  );

  const fetchOrders = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(`/api/admin/orders?${buildQuery()}`);
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to load orders');
      }
      setOrders(data.data.orders || []);
      setTotal(data.data.pagination?.total || 0);
      setTotalPages(data.data.pagination?.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch orders');
    } finally {
      setLoading(false);
    }
  }, [buildQuery, router]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const openOrderModal = (order: Order) => {
    setSelectedOrder(order);
    setEditStatus(order.fulfilmentStatus);
    setEditPaymentStatus(order.paymentStatus);
    setEditCourier(order.courierName || '');
    setEditTrackingId(order.trackingId || '');
    setEditTrackingUrl(order.trackingUrl || '');
    setEditTrackingNote(order.trackingNote || '');
    setEditDispatchedAt(toLocalDateTimeInput(order.dispatchedAt));
    setEditDeliveredAt(toLocalDateTimeInput(order.deliveredAt));
    setEditNotes(order.notes || '');
  };

  const executeOrderSave = async () => {
    if (!selectedOrder) return;
    const urlCheck = validateTrackingUrl(editTrackingUrl);
    if (!urlCheck.valid) {
      showToast(urlCheck.error || 'Invalid tracking URL', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: selectedOrder.id,
          fulfilmentStatus: editStatus,
          paymentStatus: editPaymentStatus,
          courierName: editCourier,
          trackingId: editTrackingId,
          trackingUrl: urlCheck.normalized ?? '',
          trackingNote: editTrackingNote,
          dispatchedAt: editDispatchedAt ? new Date(editDispatchedAt).toISOString() : undefined,
          deliveredAt: editDeliveredAt ? new Date(editDeliveredAt).toISOString() : undefined,
          notes: editNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Failed to update order', 'error');
        return;
      }
      showToast(`Order ${selectedOrder.orderRef} updated.`, 'success');
      if (data.data) setSelectedOrder(data.data);
      fetchOrders();
    } catch {
      showToast('Network error updating order', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClick = () => {
    if (!selectedOrder) return;
    const isCritical =
      (editStatus === 'CANCELLED' || editStatus === 'RETURNED') &&
      editStatus !== selectedOrder.fulfilmentStatus;
    if (isCritical) {
      setConfirmAction({
        title: `Confirm ${FULFILMENT_STATUS_LABELS[editStatus]}`,
        message: `Are you sure you want to mark order ${selectedOrder.orderRef} as ${FULFILMENT_STATUS_LABELS[editStatus]}? This is a terminal status.`,
        confirmLabel: `Mark as ${FULFILMENT_STATUS_LABELS[editStatus]}`,
        destructive: true,
        onConfirm: executeOrderSave,
      });
      return;
    }
    executeOrderSave();
  };

  const handleArchiveToggle = (order: Order, archive: boolean) => {
    setConfirmAction({
      title: archive ? 'Archive Order' : 'Restore Order',
      message: archive
        ? `Archive ${order.orderRef}? All financial and tracking history will remain preserved.`
        : `Restore ${order.orderRef} to the active orders list?`,
      confirmLabel: archive ? 'Archive Order' : 'Restore Order',
      onConfirm: async () => {
        const res = await fetch('/api/admin/orders', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: order.id, isArchived: archive }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showToast(data.message || 'Updated archive status', 'success');
          fetchOrders();
        } else {
          showToast(data.error || 'Archive update failed', 'error');
        }
      },
    });
  };

  const handleTestTagToggle = async (order: Order) => {
    const res = await fetch('/api/admin/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id, isTest: !order.isTest }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(
        !order.isTest ? `${order.orderRef} marked as Test Order.` : `${order.orderRef} unmarked as Test Order.`,
        'success'
      );
      fetchOrders();
    } else {
      showToast(data.error || 'Failed to update test flag', 'error');
    }
  };

  const handleDeleteOrder = (order: Order) => {
    setConfirmAction({
      title: `Permanently Delete ${order.orderRef}`,
      message: order.isTest
        ? `Permanently delete test order ${order.orderRef} (${FULFILMENT_STATUS_LABELS[order.fulfilmentStatus]}) from the LYVEN database? Deducted test stock will be restored once. This does not reverse any Razorpay transaction.`
        : `Permanently delete order ${order.orderRef} (${FULFILMENT_STATUS_LABELS[order.fulfilmentStatus]}) and all its dependent LYVEN database records? This action cannot be undone, does not restore stock, and does NOT reverse or refund any Razorpay transaction.`,
      confirmLabel: 'Delete Order',
      destructive: true,
      onConfirm: async () => {
        const res = await fetch(`/api/admin/orders?orderId=${encodeURIComponent(order.id)}&hardDelete=true`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showToast(data.message || `Order ${order.orderRef} deleted.`, 'success');
          if (selectedOrder?.id === order.id) setSelectedOrder(null);
          await fetchOrders();
          router.refresh();
        } else {
          showToast(data.error || 'Failed to delete order', 'error');
        }
      },
    });
  };

  const clearFilters = () => {
    setSearch('');
    setFulfilmentFilter('ALL');
    setPaymentFilter('ALL');
    setMethodFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const allowedNextStatuses = selectedOrder
    ? Array.from(
        new Set<FulfilmentStatus>([
          selectedOrder.fulfilmentStatus,
          ...(ALLOWED_FULFILMENT_TRANSITIONS[selectedOrder.fulfilmentStatus] || []),
        ])
      )
    : ALL_FULFILMENT_STATUSES;

  if (loading) return <LoadingState label="Loading orders..." />;
  if (error && orders.length === 0) return <ErrorState message={error} onRetry={fetchOrders} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Orders & Fulfilment"
        title="Order Operations"
        description="Search, filter, update 9-stage tracking, issue Razorpay refunds, and export records."
        actions={
          <>
            <a
              href={`/api/admin/orders?${buildQuery({ format: 'csv' })}`}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-medium text-[#0B0B0D] hover:border-[#0B0B0D]"
            >
              <Download className="w-3.5 h-3.5 text-[#8E6F32]" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={fetchOrders}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0B0B0D] text-[#FAF8F3] rounded-xl text-xs font-medium hover:bg-neutral-800"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#C9A45C]" />
              Refresh
            </button>
          </>
        }
      />

      {/* Tabs & Filters */}
      <AdminCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-neutral-200 p-1 bg-[#FAF8F3]">
            {[
              { value: 'false' as const, label: 'Active Orders' },
              { value: 'true' as const, label: 'Archived' },
            ].map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setArchivedTab(tab.value);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  archivedTab === tab.value
                    ? 'bg-[#0B0B0D] text-[#FAF8F3]'
                    : 'text-neutral-600 hover:text-[#0B0B0D]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={clearFilters}
            className="text-xs text-neutral-500 hover:text-[#0B0B0D] underline"
          >
            Clear Filters
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <AdminSearch
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search order ref, name, mobile, email, AWB..."
            label="Search orders"
          />

          <AdminFilter
            label="Fulfilment"
            value={fulfilmentFilter}
            onChange={(v) => {
              setFulfilmentFilter(v);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All Statuses' },
              ...ALL_FULFILMENT_STATUSES.map((s) => ({
                value: s,
                label: FULFILMENT_STATUS_LABELS[s],
              })),
            ]}
          />

          <AdminFilter
            label="Payment"
            value={paymentFilter}
            onChange={(v) => {
              setPaymentFilter(v);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All Payments' },
              { value: 'PAID', label: 'Paid' },
              { value: 'PENDING', label: 'Pending' },
              { value: 'FAILED', label: 'Failed' },
              { value: 'REFUNDED', label: 'Refunded' },
            ]}
          />

          <AdminFilter
            label="Method"
            value={methodFilter}
            onChange={(v) => {
              setMethodFilter(v);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All Methods' },
              { value: 'ONLINE', label: 'Online' },
              { value: 'COD', label: 'COD' },
            ]}
          />

          <AdminFilter
            label="Sort"
            value={`${sortBy}:${sortDir}`}
            onChange={(v) => {
              const [sb, sd] = v.split(':') as ['createdAt' | 'totalPaise', 'desc' | 'asc'];
              setSortBy(sb);
              setSortDir(sd);
              setPage(1);
            }}
            options={[
              { value: 'createdAt:desc', label: 'Newest First' },
              { value: 'createdAt:asc', label: 'Oldest First' },
              { value: 'totalPaise:desc', label: 'Highest Value' },
              { value: 'totalPaise:asc', label: 'Lowest Value' },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-1">
          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
            />
          </div>
        </div>
      </AdminCard>

      {/* Orders Table */}
      {orders.length === 0 ? (
        <EmptyState
          title="No orders match your filters"
          description="Try clearing search or date filters, or check the Archived tab."
        />
      ) : (
        <AdminTable>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F3] text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Items &amp; Total</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Fulfilment</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {orders.map((order) => (
                <tr key={order.id} className="hover:bg-[#FAF8F3]/60 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-mono font-semibold text-[#0B0B0D] flex items-center gap-1.5">
                      {order.orderRef}
                      {order.isTest && (
                        <span className="px-1.5 py-0.5 text-[9px] rounded bg-amber-100 text-amber-900 font-sans">
                          TEST
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {new Date(order.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="font-medium text-[#0B0B0D]">{order.customer.fullName}</div>
                    <div className="text-[11px] text-neutral-500">{order.customer.mobile}</div>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="font-mono font-semibold text-[#0B0B0D]">{formatINR(order.totalPaise)}</div>
                    <div className="text-[11px] text-neutral-500">
                      {order.items.reduce((s, i) => s + i.quantity, 0)} item(s)
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex flex-col gap-1 items-start">
                      <StatusBadge status={order.paymentStatus} />
                      <span className="text-[10px] text-neutral-500">{order.paymentMethod}</span>
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    <StatusBadge
                      status={order.fulfilmentStatus}
                      label={FULFILMENT_STATUS_LABELS[order.fulfilmentStatus]}
                    />
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openOrderModal(order)}
                        aria-label={`Inspect order ${order.orderRef}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0B0D] text-[#FAF8F3] text-[11px] hover:bg-neutral-800"
                      >
                        <Eye className="w-3 h-3 text-[#C9A45C]" />
                        Manage
                      </button>

                      <button
                        type="button"
                        onClick={() => setInvoiceOrder(order)}
                        aria-label={`Invoice for ${order.orderRef}`}
                        title="View Tax Invoice"
                        className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:text-[#0B0B0D] hover:border-[#0B0B0D]"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleArchiveToggle(order, !order.isArchived)}
                        aria-label={order.isArchived ? `Restore ${order.orderRef}` : `Archive ${order.orderRef}`}
                        title={order.isArchived ? 'Restore Order' : 'Archive Order'}
                        className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:text-[#0B0B0D] hover:border-[#0B0B0D]"
                      >
                        {order.isArchived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteOrder(order)}
                        aria-label={`Delete order ${order.orderRef}`}
                        title="Delete Order"
                        className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:text-red-700 hover:border-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTable>
      )}

      <AdminPagination page={page} totalPages={totalPages} total={total} onPageChange={setPage} />

      {/* Order Detail & Fulfilment Modal */}
      <AdminModal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Order ${selectedOrder.orderRef}` : 'Order'}
        subtitle={
          selectedOrder
            ? `Placed on ${new Date(selectedOrder.createdAt).toLocaleString('en-IN')} • ${selectedOrder.paymentMethod}`
            : undefined
        }
        maxWidth="max-w-3xl"
        footer={
          selectedOrder && (
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTestTagToggle(selectedOrder)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-300 text-xs text-neutral-700 hover:bg-neutral-100"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  {selectedOrder.isTest ? 'Unmark Test' : 'Mark as Test'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteOrder(selectedOrder)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 text-xs text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-medium text-[#0B0B0D]"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSaveClick}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0B0B0D] text-[#FAF8F3] text-xs font-medium hover:bg-neutral-800 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          )
        }
      >
        {selectedOrder && (
          <div className="space-y-6 text-xs">
            {/* Customer & Totals */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#FAF8F3] border border-neutral-200 space-y-1">
                <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#8E6F32] mb-1.5">
                  Customer &amp; Shipping Address
                </h3>
                <p className="font-semibold text-[#0B0B0D]">{selectedOrder.customer.fullName}</p>
                <p className="text-neutral-600">{selectedOrder.customer.mobile}</p>
                {selectedOrder.customer.email && (
                  <p className="text-neutral-600">{selectedOrder.customer.email}</p>
                )}
                <p className="text-neutral-700 pt-1">
                  {selectedOrder.customer.houseFlat}, {selectedOrder.customer.streetLocality},{' '}
                  {selectedOrder.customer.city}, {selectedOrder.customer.state} - {selectedOrder.customer.pinCode}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F3] border border-neutral-200 space-y-1.5">
                <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#8E6F32] mb-1.5">
                  Order Financial Summary
                </h3>
                <div className="flex justify-between">
                  <span className="text-neutral-600">Subtotal</span>
                  <span className="font-mono">{formatINR(selectedOrder.subtotalPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-600">Shipping</span>
                  <span className="font-mono">{formatINR(selectedOrder.deliveryChargePaise)}</span>
                </div>
                <div className="flex justify-between font-semibold text-[#0B0B0D] pt-1.5 border-t border-neutral-200">
                  <span>Total</span>
                  <span className="font-mono">{formatINR(selectedOrder.totalPaise)}</span>
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="border border-neutral-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FAF8F3] border-b border-neutral-200 font-semibold text-[#0B0B0D]">
                Order Items
              </div>
              <div className="divide-y divide-neutral-100">
                {selectedOrder.items.map((item, i) => (
                  <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-[#0B0B0D]">{item.name}</p>
                      <p className="text-[11px] text-neutral-500">
                        Size: {item.size} &bull; Color: {item.color} &bull; Qty: {item.quantity}
                      </p>
                    </div>
                    <span className="font-mono font-medium">{formatINR(item.totalPricePaise)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Fulfilment & Tracking Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  Fulfilment Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as FulfilmentStatus)}
                  className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                >
                  {allowedNextStatuses.map((st) => (
                    <option key={st} value={st}>
                      {FULFILMENT_STATUS_LABELS[st]} ({st})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  Payment Status
                </label>
                <select
                  value={editPaymentStatus}
                  onChange={(e) => setEditPaymentStatus(e.target.value as PaymentStatus)}
                  className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                >
                  <option value="PENDING">PENDING</option>
                  <option value="PAID">PAID</option>
                  <option value="FAILED">FAILED</option>
                  <option value="REFUNDED">REFUNDED</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  Courier Partner
                </label>
                <input
                  type="text"
                  value={editCourier}
                  onChange={(e) => setEditCourier(e.target.value)}
                  placeholder="e.g., BlueDart, Delhivery"
                  className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  AWB / Tracking ID
                </label>
                <input
                  type="text"
                  value={editTrackingId}
                  onChange={(e) => setEditTrackingId(e.target.value)}
                  placeholder="e.g., BD123456789IN"
                  className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  Tracking URL (HTTP/HTTPS only)
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={editTrackingUrl}
                    onChange={(e) => setEditTrackingUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                  />
                  {editTrackingUrl && validateTrackingUrl(editTrackingUrl).valid && (
                    <a
                      href={editTrackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 text-xs hover:border-[#0B0B0D]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  Dispatched At (Auto-set on Shipped)
                </label>
                <input
                  type="datetime-local"
                  value={editDispatchedAt}
                  onChange={(e) => setEditDispatchedAt(e.target.value)}
                  className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  Delivered At (Auto-set on Delivered)
                </label>
                <input
                  type="datetime-local"
                  value={editDeliveredAt}
                  onChange={(e) => setEditDeliveredAt(e.target.value)}
                  className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-medium uppercase tracking-wider text-[#8E6F32] mb-1">
                  Customer-Facing Tracking Note (Visible on /track &amp; emails)
                </label>
                <textarea
                  rows={2}
                  value={editTrackingNote}
                  onChange={(e) => setEditTrackingNote(e.target.value)}
                  placeholder="Public shipment update for the customer..."
                  className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                  Internal Admin Notes (Private — never exposed to customers)
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Internal warehouse/support notes..."
                  className="w-full bg-[#FAF8F3] border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
                />
              </div>
            </div>

            {/* Audit History */}
            {(selectedOrder.statusHistory?.length || 0) > 0 && (
              <div className="border border-neutral-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-[#FAF8F3] border-b border-neutral-200 font-semibold text-[#0B0B0D]">
                  Order Status &amp; Audit History
                </div>
                <div className="divide-y divide-neutral-100 max-h-52 overflow-y-auto">
                  {selectedOrder.statusHistory?.map((h) => (
                    <div key={h.id} className="px-4 py-2.5 flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium text-[#0B0B0D]">
                          {h.changeType}: {h.previousStatus ? `${h.previousStatus} -> ` : ''}
                          {h.newStatus}
                        </p>
                        {h.trackingNote && <p className="text-[11px] text-[#8E6F32]">Customer: {h.trackingNote}</p>}
                        {h.notes && <p className="text-[11px] text-neutral-500">Internal: {h.notes}</p>}
                      </div>
                      <span className="text-[10px] text-neutral-400 shrink-0">
                        {new Date(h.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </AdminModal>

      {/* Tax Invoice Modal */}
      {invoiceOrder && (
        <TaxInvoiceModal isOpen={Boolean(invoiceOrder)} order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />
      )}

      {/* Confirmation Dialog */}
      <AdminConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          setConfirmBusy(true);
          try {
            await confirmAction.onConfirm();
          } finally {
            setConfirmBusy(false);
            setConfirmAction(null);
          }
        }}
        title={confirmAction?.title || 'Confirm Action'}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.confirmLabel}
        destructive={confirmAction?.destructive}
        loading={confirmBusy}
      />
    </div>
  );
}
