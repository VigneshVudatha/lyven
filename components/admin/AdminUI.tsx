'use client';

import React, { useEffect } from 'react';
import {
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Inbox,
  RefreshCw,
} from 'lucide-react';

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-neutral-200">
      <div>
        {eyebrow && (
          <span className="inline-block text-[10px] font-medium uppercase tracking-[0.22em] text-[#8E6F32] mb-1">
            {eyebrow}
          </span>
        )}
        <h1 className="text-2xl sm:text-3xl font-serif font-semibold tracking-tight text-[#0B0B0D]">
          {title}
        </h1>
        {description && <p className="text-xs text-neutral-500 mt-1">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function AdminCard({
  children,
  className = '',
  padding = true,
}: {
  children: React.ReactNode;
  className?: string;
  padding?: boolean;
}) {
  return (
    <div
      className={`bg-white border border-neutral-200 rounded-2xl shadow-[0_1px_2px_rgba(11,11,13,0.03)] ${
        padding ? 'p-5 sm:p-6' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function AdminTable({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-white border border-neutral-200 rounded-2xl overflow-hidden ${className}`}>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

export function AdminModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-[#0B0B0D]/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white border border-neutral-200 rounded-2xl w-full ${maxWidth} max-h-[90vh] flex flex-col shadow-xl overflow-hidden`}
      >
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4 bg-[#FAF8F3]">
          <div>
            <h2 className="text-lg font-serif font-semibold text-[#0B0B0D]">{title}</h2>
            {subtitle && <p className="text-xs text-neutral-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded-lg text-neutral-500 hover:text-[#0B0B0D] hover:bg-neutral-200/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-neutral-200 bg-[#FAF8F3] flex items-center justify-end gap-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <AdminModal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-medium text-[#0B0B0D] hover:bg-neutral-100 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors disabled:opacity-50 ${
              destructive
                ? 'bg-red-700 text-white hover:bg-red-800'
                : 'bg-[#0B0B0D] text-[#FAF8F3] hover:bg-neutral-800'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-neutral-700 leading-relaxed">{message}</p>
    </AdminModal>
  );
}

export function AdminSearch({
  value,
  onChange,
  placeholder = 'Search...',
  label = 'Search',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <div className="relative flex-1 min-w-[220px]">
      <label className="sr-only">{label}</label>
      <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-white border border-neutral-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-[#0B0B0D] placeholder-neutral-400 focus:outline-none focus:border-[#0B0B0D]"
      />
    </div>
  );
}

export function AdminFilter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] font-medium uppercase tracking-wider text-neutral-500">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-white border border-neutral-200 rounded-xl px-3 py-2 text-xs text-[#0B0B0D] focus:outline-none focus:border-[#0B0B0D]"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function AdminPagination({
  page,
  totalPages,
  total,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  if (total <= 0) return null;
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 text-xs text-neutral-600">
      <span>
        Page <strong className="text-[#0B0B0D]">{page}</strong> of{' '}
        <strong className="text-[#0B0B0D]">{totalPages}</strong> &bull; {total} total records
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label="Previous page"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-[#0B0B0D] hover:border-[#0B0B0D] disabled:opacity-40"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          aria-label="Next page"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-[#0B0B0D] hover:border-[#0B0B0D] disabled:opacity-40"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

const BADGE_STYLES: Record<string, string> = {
  CONFIRMED: 'bg-[#FAF8F3] text-[#0B0B0D] border-[#C9A45C]/60',
  PROCESSING: 'bg-amber-50 text-amber-800 border-amber-200',
  READY_FOR_DISPATCH: 'bg-amber-50 text-amber-900 border-[#C9A45C]',
  SHIPPED: 'bg-neutral-100 text-[#0B0B0D] border-neutral-300',
  OUT_FOR_DELIVERY: 'bg-[#FAF8F3] text-[#8E6F32] border-[#C9A45C]',
  DELIVERED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CANCELLED: 'bg-neutral-100 text-neutral-600 border-neutral-300',
  FAILED_DELIVERY: 'bg-red-50 text-red-800 border-red-200',
  RETURNED: 'bg-neutral-200 text-neutral-800 border-neutral-400',
  PAID: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  FAILED: 'bg-red-50 text-red-800 border-red-200',
  REFUNDED: 'bg-neutral-100 text-neutral-700 border-neutral-300',
  NEW: 'bg-[#FAF8F3] text-[#8E6F32] border-[#C9A45C]',
  IN_DISCUSSION: 'bg-amber-50 text-amber-800 border-amber-200',
  DESIGN_APPROVED: 'bg-neutral-100 text-[#0B0B0D] border-neutral-300',
  COMPLETED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  ARCHIVED: 'bg-neutral-100 text-neutral-500 border-neutral-200',
  ACTIVE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  INACTIVE: 'bg-neutral-100 text-neutral-600 border-neutral-200',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const cls = BADGE_STYLES[status] || 'bg-neutral-100 text-neutral-700 border-neutral-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider border ${cls}`}
    >
      {label || status.replace(/_/g, ' ')}
    </span>
  );
}

export function LoadingState({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[45vh] gap-3 text-neutral-500">
      <div className="w-7 h-7 border-2 border-[#0B0B0D] border-t-[#C9A45C] rounded-full animate-spin" />
      <span className="text-xs">{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-2">
      <div className="w-10 h-10 rounded-full bg-[#FAF8F3] border border-[#C9A45C]/40 flex items-center justify-center text-[#8E6F32] mb-1">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#0B0B0D]">{title}</h3>
      {description && <p className="text-xs text-neutral-500 max-w-md">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="bg-red-50 border border-red-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3 text-xs text-red-800">
        <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-medium text-red-800 hover:bg-red-100 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}
