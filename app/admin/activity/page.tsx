'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import type { AdminAuditLog } from '@/types';
import {
  AdminPageHeader,
  AdminCard,
  AdminTable,
  AdminSearch,
  AdminFilter,
  AdminPagination,
  LoadingState,
  EmptyState,
  ErrorState,
} from '@/components/admin/AdminUI';

export default function AdminActivityPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('ALL');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const fetchLogs = useCallback(async () => {
    try {
      setError(null);
      const p = new URLSearchParams({
        page: String(page),
        limit: '25',
        entityType,
      });
      if (search.trim()) p.set('search', search.trim());
      const res = await fetch(`/api/admin/activity?${p.toString()}`);
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load activity logs');
      setLogs(data.data.items || []);
      setTotal(data.data.total || 0);
      setTotalPages(data.data.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch activity logs');
    } finally {
      setLoading(false);
    }
  }, [page, entityType, search, router]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  if (loading) return <LoadingState label="Loading activity logs..." />;
  if (error && logs.length === 0) return <ErrorState message={error} onRetry={fetchLogs} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Security & Governance"
        title="Activity Logs"
        description="Server-generated audit trail of administrative actions across LYVEN."
        actions={
          <button
            type="button"
            onClick={fetchLogs}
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
          placeholder="Search action, entity ID, admin..."
          label="Search activity logs"
        />
        <AdminFilter
          label="Entity"
          value={entityType}
          onChange={(v) => {
            setEntityType(v);
            setPage(1);
          }}
          options={[
            { value: 'ALL', label: 'All Entities' },
            { value: 'SESSION', label: 'Session' },
            { value: 'ORDER', label: 'Order' },
            { value: 'PRODUCT', label: 'Product' },
            { value: 'COUPON', label: 'Coupon' },
            { value: 'ENQUIRY', label: 'Enquiry' },
            { value: 'SETTINGS', label: 'Settings' },
          ]}
        />
      </AdminCard>

      {logs.length === 0 ? (
        <EmptyState title="No audit events found" description="Administrative actions will be recorded here automatically." />
      ) : (
        <AdminTable>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F3] text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Entity</th>
                <th className="py-3 px-4">Admin</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-[#FAF8F3]/60">
                  <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#0B0B0D]">
                    {log.actionType.replace(/_/g, ' ')}
                  </td>
                  <td className="py-3 px-4 font-mono text-neutral-700">
                    {log.entityType} {log.entityId ? `• ${log.entityId}` : ''}
                  </td>
                  <td className="py-3 px-4 text-neutral-600">{log.adminId}</td>
                  <td className="py-3 px-4 font-mono text-[11px] text-neutral-500 max-w-xs truncate">
                    {JSON.stringify(log.metadata || {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTable>
      )}

      <AdminPagination page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
    </div>
  );
}
