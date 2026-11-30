'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Search,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  AlertCircle,
  ArrowLeft,
  ShieldCheck,
  MapPin,
  FileText,
  MessageCircle,
  Box,
  Navigation,
  Copy,
  Check,
  RotateCcw,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import TaxInvoiceModal from '@/components/orders/TaxInvoiceModal';
import {
  NORMAL_TRACKING_STAGES,
  EXCEPTIONAL_FULFILMENT_STATUSES,
  FULFILMENT_STATUS_LABELS,
  FULFILMENT_STATUS_DESCRIPTIONS,
  isValidFulfilmentStatus,
  validateTrackingUrl,
  type FulfilmentStatus,
} from '@/lib/orders/tracking-lifecycle';
import type { CustomerTrackingEvent } from '@/types';

interface TrackedOrderData {
  orderRef: string;
  items: {
    name: string;
    size: string;
    color: string;
    quantity: number;
    unitPricePaise: number;
    totalPricePaise: number;
    image: string;
  }[];
  subtotalPaise: number;
  deliveryChargePaise: number;
  taxPaise: number;
  totalPaise: number;
  paymentMethod: string;
  paymentStatus: string;
  fulfilmentStatus: FulfilmentStatus | string;
  createdAt: string;
  dispatchedAt?: string;
  deliveredAt?: string;
  trackingNote?: string;
  trackingHistory?: CustomerTrackingEvent[];
  customer?: {
    fullName: string;
    houseFlat: string;
    streetLocality: string;
    city: string;
    state: string;
    pinCode: string;
  };
  deliveryCity: string;
  deliveryState: string;
  deliveryPinCode: string;
  courierName?: string;
  trackingId?: string;
  trackingUrl?: string;
}

const STAGE_ICONS: Record<string, typeof CheckCircle2> = {
  CONFIRMED: CheckCircle2,
  PROCESSING: Clock,
  READY_FOR_DISPATCH: Box,
  SHIPPED: Truck,
  OUT_FOR_DELIVERY: Navigation,
  DELIVERED: Package,
};

function formatEventTime(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function TrackOrderContent() {
  const searchParams = useSearchParams();
  const queryRef = searchParams.get('ref');
  const [reference, setReference] = useState(queryRef || '');
  const [mobileLast4, setMobileLast4] = useState('');
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<TrackedOrderData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  const [copiedAwb, setCopiedAwb] = useState(false);
  const [lastLookup, setLastLookup] = useState<{
    refStr: string;
    token?: string;
    mobileLast4?: string;
  } | null>(null);

  const getStoredToken = (orderRef: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      return window.sessionStorage.getItem(
        `lyven_lookup_token:${orderRef.trim().toUpperCase()}`
      );
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (queryRef) {
      setReference(queryRef);
      const storedToken = getStoredToken(queryRef);
      if (storedToken) {
        lookupOrder(queryRef, { token: storedToken });
      }
    }
  }, [queryRef]);

  const lookupOrder = async (refStr: string, opts: { token?: string; mobileLast4?: string }) => {
    setLoading(true);
    setError(null);
    setSearched(true);

    try {
      const res = await fetch('/api/orders/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref: refStr.trim(),
          token: opts.token || undefined,
          mobileLast4: opts.mobileLast4?.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        if (res.status === 429) {
          throw new Error(data.error || 'Too many lookup attempts. Please wait a few minutes and try again.');
        }
        if (res.status === 503) {
          throw new Error('Order tracking verification is temporarily unavailable. Please try again shortly.');
        }
        throw new Error(data.error || 'Order could not be verified. Please check your order reference and mobile digits.');
      }

      setOrder(data.data);
      setLastLookup({
        refStr: refStr.trim(),
        token: opts.token || undefined,
        mobileLast4: opts.mobileLast4?.trim() || undefined,
      });
    } catch (err: any) {
      setError(err.message || 'Unable to track order right now. Please check your connection and try again.');
      setOrder(null);
    } finally {
      setLoading(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reference.trim() || mobileLast4.trim().length !== 4) return;
    await lookupOrder(reference, { mobileLast4 });
  };

  // Auto-refresh tracking when customer returns to tab or every 30s for active shipments
  useEffect(() => {
    if (!order || !lastLookup) return;
    const isTerminal =
      order.fulfilmentStatus === 'DELIVERED' ||
      order.fulfilmentStatus === 'CANCELLED' ||
      order.fulfilmentStatus === 'RETURNED';

    const silentRefresh = async () => {
      try {
        const res = await fetch('/api/orders/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref: lastLookup.refStr,
            token: lastLookup.token,
            mobileLast4: lastLookup.mobileLast4,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.data) {
          setOrder(data.data);
        }
      } catch {
        // Silent background refresh ignores transient errors
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        silentRefresh();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    const interval = !isTerminal ? setInterval(silentRefresh, 30000) : null;
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      if (interval) clearInterval(interval);
    };
  }, [order?.fulfilmentStatus, lastLookup]);

  const handleCopyAwb = async (awb: string) => {
    try {
      await navigator.clipboard.writeText(awb);
      setCopiedAwb(true);
      setTimeout(() => setCopiedAwb(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const currentStatus: FulfilmentStatus = isValidFulfilmentStatus(order?.fulfilmentStatus)
    ? order!.fulfilmentStatus
    : 'CONFIRMED';

  const isExceptional = EXCEPTIONAL_FULFILMENT_STATUSES.includes(currentStatus);
  const currentNormalIdx = NORMAL_TRACKING_STAGES.indexOf(currentStatus);

  // Map historical timestamps from backend trackingHistory
  const stageTimestampMap = new Map<string, CustomerTrackingEvent>();
  if (order?.trackingHistory) {
    for (const ev of order.trackingHistory) {
      stageTimestampMap.set(ev.status, ev);
    }
  }

  const latestEvent =
    order?.trackingHistory && order.trackingHistory.length > 0
      ? order.trackingHistory[order.trackingHistory.length - 1]
      : null;

  const safeTrackingUrlCheck = validateTrackingUrl(order?.trackingUrl);
  const safeTrackingUrl =
    safeTrackingUrlCheck.valid && safeTrackingUrlCheck.normalized
      ? safeTrackingUrlCheck.normalized
      : null;

  const progressPercent =
    currentNormalIdx >= 0
      ? Math.round((currentNormalIdx / (NORMAL_TRACKING_STAGES.length - 1)) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-[#0B0B0D] py-10 sm:py-16 px-4 sm:px-6 font-sans">
      <div className="max-w-3xl mx-auto">
        {/* Navigation link */}
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[#6B6E7B] hover:text-[#0B0B0D] transition-colors mb-6 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C] rounded-md px-1 py-0.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Storefront</span>
        </Link>

        {/* Header */}
        <div className="mb-8 text-center sm:text-left">
          <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C9A45C] font-bold block mb-1">
            FULFILLMENT TRACKER
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0B0B0D]">
            Track Your Shipment
          </h1>
          <p className="text-[#6B6E7B] text-xs sm:text-sm mt-2 max-w-lg leading-relaxed">
            Enter your LYVEN order reference (e.g.{' '}
            <span className="text-[#0B0B0D] font-mono font-bold">LYV-20261012-ABC12</span>) and the last 4 digits of your checkout mobile number.
          </p>
        </div>

        {/* Tracking Search Form */}
        <form onSubmit={handleTrack} className="mb-8 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value.toUpperCase())}
                placeholder="ENTER ORDER REFERENCE"
                aria-label="Order Reference"
                className="w-full bg-white border border-[#E7E5DD] focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl pl-11 pr-4 py-3.5 text-xs sm:text-sm uppercase tracking-wider text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors font-mono shadow-xs"
                required
              />
            </div>
            <div className="sm:w-52">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={mobileLast4}
                onChange={(e) => setMobileLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="MOBILE LAST 4 DIGITS"
                aria-label="Last 4 digits of registered mobile number"
                className="w-full bg-white border border-[#E7E5DD] focus:border-[#C9A45C] focus:ring-1 focus:ring-[#C9A45C] rounded-xl px-4 py-3.5 text-xs sm:text-sm tracking-wider text-[#0B0B0D] placeholder-neutral-400 focus:outline-none transition-colors font-mono shadow-xs"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading || !reference.trim() || mobileLast4.length !== 4}
              className="bg-[#0B0B0D] hover:bg-neutral-800 text-[#FAF8F3] font-bold text-xs uppercase tracking-wider px-7 py-3.5 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin" />
                  <span>Searching...</span>
                </>
              ) : (
                'Track Order'
              )}
            </button>
          </div>
          <p className="text-[11px] text-[#6B6E7B] font-sans flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C9A45C] shrink-0" />
            <span>
              We verify the last 4 digits of your mobile number to protect your delivery address and order details.
            </span>
          </p>
        </form>

        {/* Error message */}
        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-8 flex items-start gap-3 shadow-xs"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-red-800 font-sans">Order Could Not Be Verified</h4>
              <p className="text-xs text-red-700 mt-1 font-sans">{error}</p>
              <p className="text-xs text-[#6B6E7B] mt-2 font-sans">
                Signed-in customers can also view orders in{' '}
                <Link href="/my-orders" className="underline font-semibold text-[#0B0B0D]">
                  My Orders
                </Link>
                , or contact WhatsApp{' '}
                <a href="https://wa.me/916300107759" className="underline hover:text-[#0B0B0D]">
                  +91 63001 07759
                </a>
                .
              </p>
            </div>
          </div>
        )}

        {/* Order Details View */}
        {order && (
          <div className="space-y-6">
            {/* Status Summary Banner */}
            <div className="bg-white border border-[#E7E5DD] rounded-2xl p-5 sm:p-7 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E7E5DD]">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-bold text-[#0B0B0D] tracking-wider">
                      {order.orderRef}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full font-mono ${
                        currentStatus === 'DELIVERED'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : currentStatus === 'CANCELLED' || currentStatus === 'FAILED_DELIVERY'
                          ? 'bg-red-100 text-red-800'
                          : currentStatus === 'RETURNED'
                          ? 'bg-neutral-200 text-neutral-800'
                          : 'bg-[#F6EEDF] text-[#9A7328]'
                      }`}
                    >
                      {FULFILMENT_STATUS_LABELS[currentStatus]}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B6E7B] mt-1 font-sans">
                    Placed on{' '}
                    {new Date(order.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                  <p className="text-xs sm:text-sm text-[#0B0B0D] font-medium mt-2">
                    {FULFILMENT_STATUS_DESCRIPTIONS[currentStatus]}
                  </p>
                  {latestEvent?.timestamp && (
                    <p className="text-[11px] font-mono text-[#6B6E7B] mt-1">
                      Latest Update: {formatEventTime(latestEvent.timestamp)}
                    </p>
                  )}
                </div>

                <div className="text-left sm:text-right space-y-2 shrink-0">
                  <div>
                    <p className="text-xs text-[#6B6E7B]">Total Order Amount</p>
                    <p className="text-lg font-bold font-mono text-[#0B0B0D]">{formatINR(order.totalPaise)}</p>
                    <span className="text-[10px] text-[#6B6E7B] uppercase tracking-widest font-mono">
                      {order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Prepaid (Razorpay)'} &bull; {order.paymentStatus}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setShowInvoice(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF8F3] hover:bg-[#F4F3ED] border border-[#E7E5DD] text-[#0B0B0D] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#C9A45C]" />
                      <span>GST Invoice</span>
                    </button>
                    <a
                      href={`https://wa.me/916300107759?text=${encodeURIComponent(
                        `Hi LYVEN Support, I am tracking order ${order.orderRef} and need assistance.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#25D366] hover:bg-[#20ba59] text-white rounded-xl text-xs font-semibold transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 fill-current" />
                      <span>WhatsApp Help</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Customer-visible Tracking Note (strictly sanitized from backend) */}
              {order.trackingNote && (
                <div className="mt-5 p-3.5 rounded-xl bg-[#F6EEDF]/70 border border-[#C9A45C]/50 text-xs text-[#0B0B0D]">
                  <span className="font-mono uppercase tracking-wider text-[10px] font-bold text-[#9A7328] block mb-0.5">
                    Shipment Note
                  </span>
                  <p className="font-sans leading-relaxed">{order.trackingNote}</p>
                </div>
              )}

              {/* Fulfillment Progress Timeline */}
              {!isExceptional ? (
                <div className="pt-7 pb-2">
                  {/* Desktop Horizontal 6-Stage Timeline */}
                  <div className="hidden sm:block relative">
                    <div className="absolute top-4 left-[8%] right-[8%] h-0.5 bg-[#E7E5DD]" />
                    <div
                      className="absolute top-4 left-[8%] h-0.5 bg-[#0B0B0D] transition-all duration-500"
                      style={{ width: `${Math.round(progressPercent * 0.84)}%` }}
                    />
                    <div className="grid grid-cols-6 gap-2 relative">
                      {NORMAL_TRACKING_STAGES.map((stage, idx) => {
                        const Icon = STAGE_ICONS[stage] || Package;
                        const isComplete = currentNormalIdx > idx;
                        const isCurrent = currentNormalIdx === idx;
                        const historyItem = stageTimestampMap.get(stage);
                        const stageTime =
                          historyItem?.timestamp ||
                          (stage === 'CONFIRMED' ? order.createdAt : undefined) ||
                          (stage === 'SHIPPED' ? order.dispatchedAt : undefined) ||
                          (stage === 'DELIVERED' ? order.deliveredAt : undefined);

                        return (
                          <div key={stage} className="flex flex-col items-center text-center relative z-10">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                                isComplete
                                  ? 'bg-[#0B0B0D] text-white shadow-xs'
                                  : isCurrent
                                  ? 'bg-[#C9A45C] text-[#0B0B0D] ring-4 ring-[#C9A45C]/25 shadow-xs'
                                  : 'bg-white border border-[#E7E5DD] text-gray-400'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <span
                              className={`text-[11px] mt-2.5 font-semibold leading-tight ${
                                isComplete || isCurrent ? 'text-[#0B0B0D]' : 'text-gray-400'
                              }`}
                            >
                              {FULFILMENT_STATUS_LABELS[stage]}
                            </span>
                            {(isComplete || isCurrent) && stageTime && (
                              <span className="text-[10px] font-mono text-[#6B6E7B] mt-1 leading-tight">
                                {new Date(stageTime).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mobile Vertical 6-Stage Timeline (No Horizontal Overflow) */}
                  <div className="sm:hidden space-y-4">
                    {NORMAL_TRACKING_STAGES.map((stage, idx) => {
                      const Icon = STAGE_ICONS[stage] || Package;
                      const isComplete = currentNormalIdx > idx;
                      const isCurrent = currentNormalIdx === idx;
                      const historyItem = stageTimestampMap.get(stage);
                      const stageTime =
                        historyItem?.timestamp ||
                        (stage === 'CONFIRMED' ? order.createdAt : undefined) ||
                        (stage === 'SHIPPED' ? order.dispatchedAt : undefined) ||
                        (stage === 'DELIVERED' ? order.deliveredAt : undefined);

                      return (
                        <div key={stage} className="flex items-start gap-3">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                              isComplete
                                ? 'bg-[#0B0B0D] text-white'
                                : isCurrent
                                ? 'bg-[#C9A45C] text-[#0B0B0D] ring-4 ring-[#C9A45C]/20'
                                : 'bg-white border border-[#E7E5DD] text-gray-400'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <p
                              className={`text-xs font-bold ${
                                isComplete || isCurrent ? 'text-[#0B0B0D]' : 'text-gray-400'
                              }`}
                            >
                              {FULFILMENT_STATUS_LABELS[stage]}
                            </p>
                            {(isComplete || isCurrent) && (
                              <p className="text-[11px] text-[#6B6E7B] mt-0.5">
                                {FULFILMENT_STATUS_DESCRIPTIONS[stage]}
                              </p>
                            )}
                            {(isComplete || isCurrent) && stageTime && (
                              <p className="text-[10px] font-mono text-[#6B6E7B] mt-0.5">
                                {formatEventTime(stageTime)}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Exceptional Outcomes: CANCELLED, FAILED_DELIVERY, RETURNED */
                <div className="mt-6 p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                  {currentStatus === 'RETURNED' ? (
                    <RotateCcw className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="text-xs font-mono uppercase tracking-wider font-bold text-red-800">
                      {FULFILMENT_STATUS_LABELS[currentStatus]}
                    </p>
                    <p className="text-xs text-red-700 mt-1">
                      {FULFILMENT_STATUS_DESCRIPTIONS[currentStatus]}
                    </p>
                    {latestEvent?.timestamp && (
                      <p className="text-[10px] font-mono text-red-600 mt-1">
                        Updated: {formatEventTime(latestEvent.timestamp)}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Courier Tracking Info or Pending Dispatch Message */}
              {order.courierName || order.trackingId || safeTrackingUrl ? (
                <div className="mt-6 pt-4 border-t border-[#E7E5DD] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#FAF8F3] p-4 rounded-xl">
                  <div className="space-y-1">
                    <p className="text-[10px] text-[#6B6E7B] uppercase tracking-widest font-mono">
                      Courier &amp; AWB Details
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-mono font-bold text-[#0B0B0D]">
                        {order.courierName || 'Assigned Courier'}
                        {order.trackingId ? ` — ${order.trackingId}` : ''}
                      </p>
                      {order.trackingId && (
                        <button
                          type="button"
                          onClick={() => handleCopyAwb(order.trackingId!)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E7E5DD] hover:border-[#C9A45C] text-[10px] font-mono text-[#0B0B0D] transition-colors cursor-pointer"
                          aria-label="Copy AWB tracking number"
                        >
                          {copiedAwb ? (
                            <>
                              <Check className="w-3 h-3 text-[#15803D]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3 text-[#6B6E7B]" />
                              <span>Copy AWB</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    {order.dispatchedAt && (
                      <p className="text-[10px] font-mono text-[#6B6E7B]">
                        Dispatched: {formatEventTime(order.dispatchedAt)}
                      </p>
                    )}
                  </div>
                  {safeTrackingUrl && (
                    <a
                      href={safeTrackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[#0B0B0D] underline hover:text-[#C9A45C] font-semibold shrink-0"
                    >
                      <span>Track on Courier Portal</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ) : (
                <div className="mt-6 pt-4 border-t border-[#E7E5DD] bg-[#FAF8F3] p-4 rounded-xl text-xs text-[#6B6E7B] font-sans">
                  Courier details will be available after dispatch.
                </div>
              )}
            </div>

            {/* Delivery & Items Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Delivery Destination */}
              <div className="bg-white border border-[#E7E5DD] rounded-2xl p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4 text-[#6B6E7B]">
                  <MapPin className="w-4 h-4 text-[#C9A45C]" />
                  <h3 className="text-xs uppercase tracking-wider font-bold text-[#0B0B0D] font-mono">
                    Shipping Destination
                  </h3>
                </div>
                <div className="text-xs text-[#6B6E7B] space-y-1 font-sans">
                  {order.customer?.fullName && (
                    <p className="font-bold text-[#0B0B0D]">{order.customer.fullName}</p>
                  )}
                  {order.customer?.houseFlat && (
                    <p>
                      {order.customer.houseFlat}, {order.customer.streetLocality}
                    </p>
                  )}
                  <p>
                    {order.deliveryCity}, {order.deliveryState} — {order.deliveryPinCode}
                  </p>
                  <p className="text-[#15803D] pt-2 font-mono font-semibold">
                    Verified for Pan-India Dispatch
                  </p>
                </div>

                {currentStatus === 'CONFIRMED' && (
                  <div className="mt-4 pt-3 border-t border-[#E7E5DD] text-[11px] text-[#6B6E7B]">
                    <p className="mb-1 text-[#0B0B0D] font-semibold">Need to update shipping address?</p>
                    <a
                      href={`https://wa.me/916300107759?text=${encodeURIComponent(
                        `Hi LYVEN Support, I would like to request a change/cancellation for my confirmed order ${order.orderRef} before dispatch.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#C9A45C] hover:underline font-bold"
                    >
                      Request modification before warehouse dispatch &rarr;
                    </a>
                  </div>
                )}
              </div>

              {/* Package Items with Thumbnails */}
              <div className="bg-white border border-[#E7E5DD] rounded-2xl p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4 text-[#6B6E7B]">
                  <Package className="w-4 h-4 text-[#C9A45C]" />
                  <h3 className="text-xs uppercase tracking-wider font-bold text-[#0B0B0D] font-mono">
                    Package Contents
                  </h3>
                </div>
                <div className="space-y-3">
                  {order.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between items-center gap-3 text-xs pb-3 border-b border-[#E7E5DD] last:border-0 last:pb-0"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-14 rounded-lg bg-[#F4F3ED] border border-[#E7E5DD] overflow-hidden shrink-0 flex items-center justify-center p-1">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <Package className="w-4 h-4 text-[#6B6E7B]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-[#0B0B0D] line-clamp-2">{item.name}</p>
                          <p className="text-[#6B6E7B] font-mono text-[11px] mt-0.5">
                            Size: {item.size} &times; {item.quantity}
                          </p>
                        </div>
                      </div>
                      <p className="font-mono font-bold text-[#0B0B0D] shrink-0">
                        {formatINR(item.totalPricePaise)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Tax Invoice Modal */}
            <TaxInvoiceModal
              order={order}
              isOpen={showInvoice}
              onClose={() => setShowInvoice(false)}
            />
          </div>
        )}

        {/* Brand note */}
        {!order && !searched && (
          <div className="mt-12 p-6 rounded-2xl bg-white border border-[#E7E5DD] text-center shadow-xs">
            <ShieldCheck className="w-8 h-8 text-[#C9A45C] mx-auto mb-3" />
            <h3 className="text-sm font-bold text-[#0B0B0D] mb-1 font-sans">Pan-India Express Dispatch</h3>
            <p className="text-xs text-[#6B6E7B] max-w-md mx-auto leading-relaxed font-sans">
              Every LYVEN garment is inspected for stitching and print quality before dispatch from our Bengaluru warehouse. Courier details are updated here upon dispatch.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-[#FAF8F3] flex flex-col items-center justify-center font-sans">
          <div className="w-8 h-8 border-2 border-[#C9A45C] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-xs font-mono uppercase tracking-widest text-[#6B6E7B]">Loading Tracker...</p>
        </div>
      }
    >
      <TrackOrderContent />
    </Suspense>
  );
}
