-- =============================================================================
-- MR ENGINEER — Migration 001: Core Schema, Constraints, Indexes & RPC
-- Location: Tiruppur, Tamil Nadu, India
-- Payment Mode: Cash on Delivery (COD) only. No pricing stored or displayed.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Service Categories (Mobile Care & Home Care)
CREATE TABLE IF NOT EXISTS public.service_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  division TEXT NOT NULL CHECK (division IN ('mobile_care', 'home_care')),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 400),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Individual Services (Strict No-Pricing Policy; Mandatory Editable Warranty)
CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.service_categories(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 100),
  short_description TEXT NOT NULL CHECK (char_length(trim(short_description)) BETWEEN 10 AND 600),
  includes JSONB NOT NULL DEFAULT '[]'::jsonb,
  warranty_duration TEXT NOT NULL,
  warranty_coverage TEXT NOT NULL,
  warranty_conditions TEXT NOT NULL,
  image_key TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Appointment Time Slots
CREATE TABLE IF NOT EXISTS public.appointment_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_label TEXT NOT NULL UNIQUE,
  start_hour INTEGER NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
  end_hour INTEGER NOT NULL CHECK (end_hour BETWEEN 1 AND 24),
  max_bookings_per_day INTEGER NOT NULL DEFAULT 4 CHECK (max_bookings_per_day >= 1),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Blocked Dates / Slot Overrides (Admin Availability Controls)
CREATE TABLE IF NOT EXISTS public.blocked_slot_dates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocked_date DATE NOT NULL,
  slot_id UUID REFERENCES public.appointment_slots(id) ON DELETE CASCADE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (blocked_date, slot_id)
);

-- 5. Customer Bookings (Private PII — Protected by RLS, COD Only)
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL CHECK (char_length(trim(customer_name)) BETWEEN 2 AND 100),
  phone TEXT NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),
  address TEXT NOT NULL CHECK (char_length(trim(address)) BETWEEN 10 AND 400),
  division TEXT NOT NULL CHECK (division IN ('mobile_care', 'home_care')),
  category_id UUID NOT NULL REFERENCES public.service_categories(id) ON DELETE RESTRICT,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  category_name TEXT NOT NULL,
  service_name TEXT NOT NULL,
  warranty_snapshot TEXT NOT NULL,
  appointment_date DATE NOT NULL,
  slot_id UUID NOT NULL REFERENCES public.appointment_slots(id) ON DELETE RESTRICT,
  appointment_slot TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'COD' CHECK (payment_method = 'COD'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Customer Reviews & Photo Submissions (Pending Until Owner Approval)
CREATE TABLE IF NOT EXISTS public.customer_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 2 AND 80),
  locality TEXT NOT NULL DEFAULT 'Tiruppur',
  division TEXT CHECK (division IN ('mobile_care', 'home_care')),
  service_name TEXT,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  feedback TEXT NOT NULL CHECK (char_length(trim(feedback)) BETWEEN 10 AND 1000),
  photo_path TEXT,
  consent_given BOOLEAN NOT NULL CHECK (consent_given = true),
  is_approved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ
);

-- 7. Editable Global Service Warranty Policy
CREATE TABLE IF NOT EXISTS public.warranty_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  general_terms TEXT NOT NULL,
  claim_process TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Single Owner-Only Administrator Mapping (No Public Admin Registration)
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role = 'owner'),
  singleton_lock BOOLEAN NOT NULL DEFAULT true UNIQUE CHECK (singleton_lock = true),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Admin Audit Logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for fast queries without exposing table contents
CREATE INDEX IF NOT EXISTS idx_categories_division ON public.service_categories(division, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_services_category ON public.services(category_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_bookings_code ON public.bookings(booking_code);
CREATE INDEX IF NOT EXISTS idx_bookings_date_slot ON public.bookings(appointment_date, slot_id) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_bookings_status_created ON public.bookings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_approved ON public.customer_reviews(is_approved, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.admin_audit_logs(created_at DESC);

-- Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_service_categories_updated ON public.service_categories;
CREATE TRIGGER trg_service_categories_updated
  BEFORE UPDATE ON public.service_categories
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_services_updated ON public.services;
CREATE TRIGGER trg_services_updated
  BEFORE UPDATE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_bookings_updated ON public.bookings;
CREATE TRIGGER trg_bookings_updated
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Safe public RPC to check slot counts for a date without exposing bookings PII
CREATE OR REPLACE FUNCTION public.get_slot_availability(target_date DATE)
RETURNS TABLE (
  slot_id UUID,
  slot_label TEXT,
  start_hour INTEGER,
  end_hour INTEGER,
  max_bookings_per_day INTEGER,
  booked_count INTEGER,
  remaining_count INTEGER,
  is_blocked BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.id AS slot_id,
    s.slot_label,
    s.start_hour,
    s.end_hour,
    s.max_bookings_per_day,
    COALESCE(COUNT(b.id), 0)::INTEGER AS booked_count,
    GREATEST(0, s.max_bookings_per_day - COALESCE(COUNT(b.id), 0))::INTEGER AS remaining_count,
    EXISTS (
      SELECT 1
      FROM public.blocked_slot_dates blk
      WHERE blk.blocked_date = target_date
        AND (blk.slot_id IS NULL OR blk.slot_id = s.id)
    ) AS is_blocked
  FROM public.appointment_slots s
  LEFT JOIN public.bookings b
    ON b.slot_id = s.id
    AND b.appointment_date = target_date
    AND b.status <> 'cancelled'
  WHERE s.is_active = true
  GROUP BY s.id, s.slot_label, s.start_hour, s.end_hour, s.max_bookings_per_day, s.sort_order
  ORDER BY s.sort_order ASC, s.start_hour ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_slot_availability(DATE) TO anon, authenticated, service_role;
