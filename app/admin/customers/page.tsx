'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Download, RefreshCw, Eye } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import type { CustomerSummary, Order } from '@/types';
import {
  AdminPageHeader,
  AdminCard,
  AdminTable,
  AdminModal,
  AdminSearch,
  AdminFilter,
  AdminPagination,
  StatusBadge,
  LoadingState,
  EmptyState,
  ErrorState,
} from '@/components/admin/AdminUI';

export default function AdminCustomersPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [repeatOnly, setRepeatOnly] = useState('false');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const buildQuery = useCallback(
    (extra?: Record<string, string>) => {
      const p = new URLSearchParams({
        page: String(page),
        limit: '20',
        repeatOnly,
      });
      if (search.trim()) p.set('search', search.trim());
      if (dateFrom) p.set('dateFrom', dateFrom);
      if (dateTo) p.set('dateTo', dateTo);
      if (extra) Object.entries(extra).forEach(([k, v]) => p.set(k, v));
      return p.toString();
    },
    [page, repeatOnly, search, dateFrom, dateTo]
  );

  const fetchCustomers = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(`/api/admin/customers?${buildQuery()}`);
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load customers');
      setCustomers(data.data.customers || []);
      setTotal(data.data.pagination?.total || 0);
      setTotalPages(data.data.pagination?.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch customers');
    } finally {
      setLoading(false);
    }
  }, [buildQuery, router]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const openCustomerDrawer = async (c: CustomerSummary) => {
    setSelectedCustomer(c);
    setLoadingOrders(true);
    try {
      const res = await fetch(`/api/admin/customers?customerKey=${encodeURIComponent(c.customerKey)}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setCustomerOrders(data.data.orders || []);
      }
    } finally {
      setLoadingOrders(false);
    }
  };

  if (loading) return <LoadingState label="Loading customer directory..." />;
  if (error && customers.length === 0) return <ErrorState message={error} onRetry={fetchCustomers} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Customer CRM"
        title="Customers"
        description="Aggregated customer directory, repeat buyer insights, and lifetime order value."
        actions={
          <>
            <a
              href={`/api/admin/customers?${buildQuery({ format: 'csv' })}`}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-medium text-[#0B0B0D] hover:border-[#0B0B0D]"
            >
              <Download className="w-3.5 h-3.5 text-[#8E6F32]" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={fetchCustomers}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0B0B0D] text-[#FAF8F3] rounded-xl text-xs font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#C9A45C]" />
              Refresh
            </button>
          </>
        }
      />

      <AdminCard className="flex flex-wrap items-end gap-3">
        <AdminSearch
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search name, mobile, email, city..."
          label="Search customers"
        />

        <AdminFilter
          label="Segment"
          value={repeatOnly}
          onChange={(v) => {
            setRepeatOnly(v);
            setPage(1);
          }}
          options={[
            { value: 'false', label: 'All Customers' },
            { value: 'true', label: 'Repeat Buyers Only' },
          ]}
        />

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
      </AdminCard>

      {customers.length === 0 ? (
        <EmptyState title="No customers found" description="No non-test customer orders matched your filters." />
      ) : (
        <AdminTable>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F3] text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Orders</th>
                <th className="py-3 px-4">Lifetime Value</th>
                <th className="py-3 px-4">Last Order</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {customers.map((c) => (
                <tr key={c.customerKey} className="hover:bg-[#FAF8F3]/60">
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-[#0B0B0D] flex items-center gap-2">
                      {c.fullName}
                      {c.isRepeat && (
                        <span className="px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider bg-[#FAF8F3] border border-[#C9A45C] text-[#8E6F32]">
                          Repeat
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-mono text-[#0B0B0D]">{c.mobile}</div>
                    {c.email && <div className="text-[11px] text-neutral-500">{c.email}</div>}
                  </td>
                  <td className="py-3.5 px-4 text-neutral-600">
                    {c.city}, {c.state}
                  </td>
                  <td className="py-3.5 px-4 font-mono">{c.totalOrders}</td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-[#0B0B0D]">
                    {formatINR(c.lifetimeValuePaise)}
                  </td>
                  <td className="py-3.5 px-4 text-neutral-500">
                    {new Date(c.lastOrderDate).toLocaleDateString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openCustomerDrawer(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0B0D] text-[#FAF8F3] text-[11px]"
                    >
                      <Eye className="w-3 h-3 text-[#C9A45C]" />
                      History
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTable>
      )}

      <AdminPagination page={page} totalPages={totalPages} total={total} onPageChange={setPage} />

      <AdminModal
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer ? selectedCustomer.fullName : 'Customer'}
        subtitle={
          selectedCustomer
            ? `${selectedCustomer.mobile}${selectedCustomer.email ? ` • ${selectedCustomer.email}` : ''}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        {selectedCustomer && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-[#FAF8F3] border border-neutral-200">
                <span className="text-[10px] uppercase text-neutral-500">Total Orders</span>
                <p className="text-lg font-serif font-semibold mt-0.5">{selectedCustomer.totalOrders}</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF8F3] border border-neutral-200">
                <span className="text-[10px] uppercase text-neutral-500">Lifetime Value</span>
                <p className="text-lg font-serif font-semibold mt-0.5">
                  {formatINR(selectedCustomer.lifetimeValuePaise)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF8F3] border border-neutral-200">
                <span className="text-[10px] uppercase text-neutral-500">First Order</span>
                <p className="text-sm font-medium mt-1">
                  {new Date(selectedCustomer.firstOrderDate).toLocaleDateString('en-IN')}
                </p>
              </div>
            </div>

            <div className="border border-neutral-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FAF8F3] border-b border-neutral-200 font-semibold">
                Order History
              </div>
              {loadingOrders ? (
                <div className="p-6 text-center text-neutral-500">Loading orders...</div>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {customerOrders.map((o) => (
                    <div key={o.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-mono font-semibold text-[#0B0B0D]">{o.orderRef}</p>
                        <p className="text-[11px] text-neutral-500">
                          {new Date(o.createdAt).toLocaleDateString('en-IN')} &bull; {o.paymentMethod}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge status={o.fulfilmentStatus} />
                        <span className="font-mono font-semibold">{formatINR(o.totalPaise)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModal>
    </div>
  );
}
