-- ====================================================================
-- LYVEN ADMIN PORTAL 2.0 MIGRATION
-- Date: 2026-11-30
-- Safe for existing production data: additive only, preserves all rows.
-- Apply manually via Supabase SQL Editor or `supabase db push`.
-- ====================================================================

-- 1. ORDERS: test/archive flags, idempotent test stock restore & CRM indexes
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS test_stock_restored BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_orders_customer_mobile ON public.orders (customer_mobile);
CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON public.orders (customer_email);

-- 2. CUSTOM DESIGN ENQUIRIES: Admin notes & filtering index
ALTER TABLE public.custom_design_enquiries
    ADD COLUMN IF NOT EXISTS admin_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_custom_design_enquiries_status_created
    ON public.custom_design_enquiries (status, created_at DESC);

-- 3. ADMIN AUDIT LOGS (Server-generated immutable activity log)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id TEXT PRIMARY KEY DEFAULT ('alog_' || substr(gen_random_uuid()::text, 1, 12)),
    action_type TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    admin_id TEXT NOT NULL DEFAULT 'admin',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity ON public.admin_audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action ON public.admin_audit_logs (action_type);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role full access admin_audit_logs" ON public.admin_audit_logs;
CREATE POLICY "Service role full access admin_audit_logs"
    ON public.admin_audit_logs FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 4. STORE SETTINGS (Non-secret business configuration)
CREATE TABLE IF NOT EXISTS public.store_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_by TEXT NOT NULL DEFAULT 'admin',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role full access store_settings" ON public.store_settings;
CREATE POLICY "Service role full access store_settings"
    ON public.store_settings FOR ALL TO service_role USING (true) WITH CHECK (true);
