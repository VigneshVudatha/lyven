'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Download, RefreshCw } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import {
  AdminPageHeader,
  AdminCard,
  AdminTable,
  LoadingState,
  ErrorState,
} from '@/components/admin/AdminUI';

interface ReportPayload {
  totalOrders: number;
  grossSalesPaise: number;
  netSalesPaise: number;
  paidRevenuePaise: number;
  pendingCodPaise: number;
  onlinePaidPaise: number;
  codPaidPaise: number;
  taxableValuePaise: number;
  totalGstPaise: number;
  productPerformance: Array<{ productId: string; name: string; unitsSold: number; revenuePaise: number }>;
}

const PRESETS = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
  { value: 'all', label: 'All Time' },
  { value: 'custom', label: 'Custom' },
] as const;

export default function AdminReportsPage() {
  const router = useRouter();
  const [preset, setPreset] = useState('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const buildParams = useCallback(() => {
    const p = new URLSearchParams({ preset });
    if (preset === 'custom') {
      if (from) p.set('from', from);
      if (to) p.set('to', to);
    }
    return p.toString();
  }, [preset, from, to]);

  const fetchReport = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(`/api/admin/reports?${buildParams()}`);
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load report');
      setReport(data.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate report');
    } finally {
      setLoading(false);
    }
  }, [buildParams, router]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  if (loading) return <LoadingState label="Generating financial reports..." />;
  if (error && !report) return <ErrorState message={error} onRetry={fetchReport} />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Financial & GST Reports"
        title="Reports & Exports"
        description="Accurate breakdown of gross sales, net sales, collected revenue, pending COD, and 5% GST."
        actions={
          <>
            <a
              href={`/api/admin/reports?${buildParams()}&format=csv`}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-medium text-[#0B0B0D] hover:border-[#0B0B0D]"
            >
              <Download className="w-3.5 h-3.5 text-[#8E6F32]" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={fetchReport}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0B0B0D] text-[#FAF8F3] rounded-xl text-xs font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#C9A45C]" />
              Refresh
            </button>
          </>
        }
      />

      <AdminCard className="flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap gap-1 bg-[#FAF8F3] border border-neutral-200 rounded-xl p-1">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => setPreset(p.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                preset === p.value ? 'bg-[#0B0B0D] text-[#FAF8F3]' : 'text-neutral-600'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="border border-neutral-200 rounded-xl px-3 py-1.5 text-xs"
            />
            <span className="text-xs text-neutral-400">to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="border border-neutral-200 rounded-xl px-3 py-1.5 text-xs"
            />
          </div>
        )}
      </AdminCard>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Gross Sales', value: formatINR(report?.grossSalesPaise || 0), sub: `${report?.totalOrders || 0} orders in scope` },
          { label: 'Net Sales', value: formatINR(report?.netSalesPaise || 0), sub: 'Excludes cancelled & returned orders' },
          { label: 'Paid Revenue (Collected)', value: formatINR(report?.paidRevenuePaise || 0), sub: `Online ${formatINR(report?.onlinePaidPaise || 0)} • COD ${formatINR(report?.codPaidPaise || 0)}` },
          { label: 'Pending COD Receivable', value: formatINR(report?.pendingCodPaise || 0), sub: 'Uncollected cash-on-delivery orders' },
        ].map((card) => (
          <AdminCard key={card.label}>
            <span className="text-[11px] uppercase tracking-wider font-medium text-neutral-500">{card.label}</span>
            <p className="text-2xl font-serif font-semibold text-[#0B0B0D] mt-1">{card.value}</p>
            <p className="text-[11px] text-neutral-500 mt-1">{card.sub}</p>
          </AdminCard>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <AdminCard>
          <h2 className="text-sm font-semibold text-[#0B0B0D] mb-1">5% GST Summary (Collected)</h2>
          <p className="text-xs text-neutral-500 mb-4">Inclusive GST calculation on collected revenue</p>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-2 border-b border-neutral-100">
              <span className="text-neutral-600">Taxable Value</span>
              <span className="font-mono font-medium">{formatINR(report?.taxableValuePaise || 0)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-neutral-100">
              <span className="text-neutral-600">Total GST (5%)</span>
              <span className="font-mono font-medium">{formatINR(report?.totalGstPaise || 0)}</span>
            </div>
            <div className="flex justify-between py-2 font-semibold text-[#0B0B0D]">
              <span>Collected Invoice Total</span>
              <span className="font-mono">{formatINR(report?.paidRevenuePaise || 0)}</span>
            </div>
          </div>
        </AdminCard>

        <AdminTable className="lg:col-span-2">
          <div className="px-5 py-4 border-b border-neutral-200 bg-[#FAF8F3]">
            <h2 className="text-sm font-semibold text-[#0B0B0D]">Product Performance</h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Units Sold</th>
                <th className="py-3 px-4 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(report?.productPerformance.length || 0) === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-neutral-400">
                    No product sales in selected range.
                  </td>
                </tr>
              ) : (
                report?.productPerformance.map((p) => (
                  <tr key={p.productId}>
                    <td className="py-3 px-4 font-medium text-[#0B0B0D]">{p.name}</td>
                    <td className="py-3 px-4 font-mono">{p.unitsSold}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-right">
                      {formatINR(p.revenuePaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminTable>
      </div>
    </div>
  );
}
