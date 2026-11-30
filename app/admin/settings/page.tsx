'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, ShieldCheck } from 'lucide-react';
import type { StoreSettingsData } from '@/types';
import {
  AdminPageHeader,
  AdminCard,
  LoadingState,
  ErrorState,
} from '@/components/admin/AdminUI';
import { useAdminToast } from '@/components/admin/AdminToast';

export default function AdminSettingsPage() {
  const router = useRouter();
  const { showToast } = useAdminToast();

  const [settings, setSettings] = useState<StoreSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = async () => {
    try {
      setError(null);
      const res = await fetch('/api/admin/settings');
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load settings');
      setSettings(data.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Failed to save settings', 'error');
        return;
      }
      setSettings(data.data);
      showToast('Store settings saved.', 'success');
    } catch {
      showToast('Network error saving settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading store settings..." />;
  if (error && !settings) return <ErrorState message={error} onRetry={loadSettings} />;
  if (!settings) return null;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Configuration"
        title="Store Settings"
        description="Manage non-secret business, shipping, GST, and invoice display settings."
      />

      <div className="p-4 rounded-2xl bg-white border border-[#C9A45C]/40 flex items-center gap-3 text-xs text-neutral-700">
        <ShieldCheck className="w-4 h-4 text-[#8E6F32] shrink-0" />
        <span>
          API keys, Razorpay secrets, and Supabase service credentials are strictly server-only via environment variables and are never displayed or editable here.
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <AdminCard className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="md:col-span-2 pb-2 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-[#0B0B0D]">Storefront &amp; Support Contact</h2>
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Store Display Name
            </label>
            <input
              required
              value={settings.storeName}
              onChange={(e) => setSettings({ ...settings, storeName: e.target.value })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Contact Email
            </label>
            <input
              type="email"
              required
              value={settings.contactEmail}
              onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Support WhatsApp Number
            </label>
            <input
              value={settings.supportWhatsApp}
              onChange={(e) => setSettings({ ...settings, supportWhatsApp: e.target.value })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
        </AdminCard>

        <AdminCard className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="md:col-span-2 pb-2 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-[#0B0B0D]">Shipping, GST &amp; Invoice Details</h2>
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Standard Shipping Fee (INR)
            </label>
            <input
              type="number"
              min={0}
              value={Math.round(settings.shippingFeePaise / 100)}
              onChange={(e) =>
                setSettings({ ...settings, shippingFeePaise: Math.max(0, Number(e.target.value) * 100) })
              }
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Free Shipping Threshold (INR)
            </label>
            <input
              type="number"
              min={0}
              value={Math.round(settings.freeShippingThresholdPaise / 100)}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  freeShippingThresholdPaise: Math.max(0, Number(e.target.value) * 100),
                })
              }
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              GST Rate (%)
            </label>
            <input
              type="number"
              min={0}
              max={28}
              step="0.5"
              value={settings.gstRatePercent}
              onChange={(e) => setSettings({ ...settings, gstRatePercent: Number(e.target.value) })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Legal Business Name (Invoice)
            </label>
            <input
              value={settings.gstLegalName}
              onChange={(e) => setSettings({ ...settings, gstLegalName: e.target.value })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              GSTIN (Optional)
            </label>
            <input
              value={settings.gstin || ''}
              onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2 font-mono uppercase"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-500 mb-1">
              Invoice Footer Note
            </label>
            <input
              value={settings.invoiceFooterNote}
              onChange={(e) => setSettings({ ...settings, invoiceFooterNote: e.target.value })}
              className="w-full border border-neutral-200 rounded-xl px-3 py-2"
            />
          </div>
        </AdminCard>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B0B0D] text-[#FAF8F3] text-xs font-medium hover:bg-neutral-800 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-[#C9A45C]" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
