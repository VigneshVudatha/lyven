'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw, Eye, ExternalLink } from 'lucide-react';
import type { CustomDesignEnquiry, CustomDesignEnquiryStatus } from '@/types';
import { ENQUIRY_ALLOWED_TRANSITIONS } from '@/lib/admin/portal-utils';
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
import { useAdminToast } from '@/components/admin/AdminToast';

const ALL_ENQUIRY_STATUSES: CustomDesignEnquiryStatus[] = [
  'NEW',
  'IN_DISCUSSION',
  'DESIGN_APPROVED',
  'COMPLETED',
  'ARCHIVED',
];

export default function AdminEnquiriesPage() {
  const router = useRouter();
  const { showToast } = useAdminToast();

  const [enquiries, setEnquiries] = useState<CustomDesignEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selected, setSelected] = useState<CustomDesignEnquiry | null>(null);
  const [editStatus, setEditStatus] = useState<CustomDesignEnquiryStatus>('NEW');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchEnquiries = useCallback(async () => {
    try {
      setError(null);
      const p = new URLSearchParams({
        page: String(page),
        limit: '20',
        status: statusFilter,
      });
      if (search.trim()) p.set('search', search.trim());
      if (dateFrom) p.set('dateFrom', dateFrom);
      if (dateTo) p.set('dateTo', dateTo);

      const res = await fetch(`/api/admin/enquiries?${p.toString()}`);
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load enquiries');
      setEnquiries(data.data.enquiries || []);
      setTotal(data.data.pagination?.total || 0);
      setTotalPages(data.data.pagination?.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch enquiries');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search, dateFrom, dateTo, router]);

  useEffect(() => {
    fetchEnquiries();
  }, [fetchEnquiries]);

  const openModal = (enq: CustomDesignEnquiry) => {
    setSelected(enq);
    setEditStatus(enq.status);
    setEditNotes(enq.adminNotes || '');
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/enquiries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selected.id,
          status: editStatus,
          adminNotes: editNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Failed to update enquiry', 'error');
        return;
      }
      showToast(`Enquiry ${selected.enquiryRef} updated.`, 'success');
      setSelected(null);
      fetchEnquiries();
    } catch {
      showToast('Network error updating enquiry', 'error');
    } finally {
      setSaving(false);
    }
  };

  const allowedStatuses = selected
    ? Array.from(new Set<CustomDesignEnquiryStatus>([selected.status, ...(ENQUIRY_ALLOWED_TRANSITIONS[selected.status] || [])]))
    : ALL_ENQUIRY_STATUSES;

  if (loading) return <LoadingState label="Loading custom design enquiries..." />;
  if (error && enquiries.length === 0) return <ErrorState message={error} onRetry={fetchEnquiries} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Custom Design Studio"
        title="Custom Enquiries"
        description="Review bespoke garment requests, private artwork uploads, and studio status."
        actions={
          <button
            type="button"
            onClick={fetchEnquiries}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0B0B0D] text-[#FAF8F3] rounded-xl text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#C9A45C]" />
            Refresh
          </button>
        }
      />

      <AdminCard className="flex flex-wrap items-end gap-3">
        <AdminSearch
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search ref, apparel, customer name or phone..."
          label="Search enquiries"
        />

        <AdminFilter
          label="Status"
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          options={[
            { value: 'ALL', label: 'All Statuses' },
            ...ALL_ENQUIRY_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') })),
          ]}
        />

        <div>
          <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
            From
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
            To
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

      {enquiries.length === 0 ? (
        <EmptyState title="No custom design enquiries" description="Submissions from Custom Design Studio will appear here." />
      ) : (
        <AdminTable>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F3] text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Apparel &amp; Fabric</th>
                <th className="py-3 px-4">Artwork</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {enquiries.map((enq) => (
                <tr key={enq.id} className="hover:bg-[#FAF8F3]/60">
                  <td className="py-3.5 px-4">
                    <div className="font-mono font-semibold text-[#0B0B0D]">{enq.enquiryRef}</div>
                    <div className="text-[11px] text-neutral-500">
                      {new Date(enq.createdAt).toLocaleDateString('en-IN')}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-[#0B0B0D]">{enq.customerName || 'Guest'}</div>
                    {enq.customerPhone && <div className="text-[11px] text-neutral-500">{enq.customerPhone}</div>}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-[#0B0B0D]">{enq.apparelName}</div>
                    <div className="text-[11px] text-neutral-500">{enq.fabric}</div>
                  </td>
                  <td className="py-3.5 px-4 text-neutral-600">
                    {enq.signedArtworkUrl ? 'Uploaded (Signed)' : enq.referenceFileName || 'None'}
                  </td>
                  <td className="py-3.5 px-4">
                    <StatusBadge status={enq.status} />
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openModal(enq)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0B0D] text-[#FAF8F3] text-[11px]"
                    >
                      <Eye className="w-3 h-3 text-[#C9A45C]" />
                      Review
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
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Enquiry ${selected.enquiryRef}` : 'Enquiry'}
        subtitle={selected ? `${selected.apparelName} • ${selected.fabric}` : undefined}
        footer={
          <>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-medium text-[#0B0B0D]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#0B0B0D] text-[#FAF8F3] text-xs font-medium disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Update'}
            </button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-[#FAF8F3] border border-neutral-200 space-y-1.5">
              <p>
                <strong>Customer:</strong> {selected.customerName || 'Guest'}{' '}
                {selected.customerPhone ? `(${selected.customerPhone})` : ''}
              </p>
              {selected.description && (
                <p>
                  <strong>Design Brief:</strong> {selected.description}
                </p>
              )}
              {selected.whatsappUrl && (
                <a
                  href={selected.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#8E6F32] underline pt-1"
                >
                  Open WhatsApp Thread <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {selected.signedArtworkUrl && (
              <div className="border border-neutral-200 rounded-xl p-3 bg-white">
                <p className="text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-2">
                  Uploaded Artwork (Private Signed Preview)
                </p>
                <img
                  src={selected.signedArtworkUrl}
                  alt={selected.referenceFileName || 'Customer artwork'}
                  className="max-h-64 rounded-lg border border-neutral-200 object-contain mx-auto"
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                Enquiry Status
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as CustomDesignEnquiryStatus)}
                className="w-full bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
              >
                {allowedStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
                Internal Studio Notes
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Internal sizing, print, or pricing notes..."
                className="w-full bg-[#FAF8F3] border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D]"
              />
            </div>
          </div>
        )}
      </AdminModal>
    </div>
  );
}
