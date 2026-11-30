-- ====================================================================
-- LYVEN ORDER TRACKING SYSTEM UPGRADE MIGRATION
-- Date: 2026-11-30
-- Safe for existing production orders: preserves all existing rows.
-- ====================================================================

-- 1. Safely drop any existing CHECK constraint on public.orders.fulfilment_status
DO $$
DECLARE
    constraint_rec RECORD;
BEGIN
    FOR constraint_rec IN
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        WHERE nsp.nspname = 'public'
          AND rel.relname = 'orders'
          AND con.contype = 'c'
          AND pg_get_constraintdef(con.oid) ILIKE '%fulfilment_status%'
    LOOP
        EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS %I', constraint_rec.conname);
    END LOOP;
END $$;

-- 2. Add expanded 9-status CHECK constraint on public.orders.fulfilment_status
ALTER TABLE public.orders
    ADD CONSTRAINT orders_fulfilment_status_check
    CHECK (
        fulfilment_status IN (
            'CONFIRMED',
            'PROCESSING',
            'READY_FOR_DISPATCH',
            'SHIPPED',
            'OUT_FOR_DELIVERY',
            'DELIVERED',
            'CANCELLED',
            'FAILED_DELIVERY',
            'RETURNED'
        )
    );

-- 3. Add nullable logistics timestamps and customer-visible tracking note to public.orders
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS tracking_note TEXT;

-- 4. Add customer-visible tracking_note column to public.order_status_history
--    so internal admin notes (notes) remain strictly separated from customer-visible notes.
ALTER TABLE public.order_status_history
    ADD COLUMN IF NOT EXISTS tracking_note TEXT;

-- 5. Add chronological composite index on order_status_history if not present
--    (idx_order_status_history_order already exists from 20261021_init_lyven_schema.sql)
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_created
    ON public.order_status_history (order_id, created_at ASC);
