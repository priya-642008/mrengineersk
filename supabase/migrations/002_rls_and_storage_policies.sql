-- =============================================================================
-- MR ENGINEER — Migration 002: Row Level Security (RLS) & Private Storage Bucket
-- Least-privilege policies protecting all private customer data
-- =============================================================================

-- Helper: Verify caller is the single authenticated owner administrator
CREATE OR REPLACE FUNCTION public.is_owner_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE id = auth.uid()
      AND role = 'owner'
  );
$$;

-- Enable RLS on every table
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_slot_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warranty_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. Public Read-Only Catalog Tables (Active items only for public)
DROP POLICY IF EXISTS "Public view active categories" ON public.service_categories;
CREATE POLICY "Public view active categories"
  ON public.service_categories FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_owner_admin());

DROP POLICY IF EXISTS "Owner manage categories" ON public.service_categories;
CREATE POLICY "Owner manage categories"
  ON public.service_categories FOR ALL
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS "Public view active services" ON public.services;
CREATE POLICY "Public view active services"
  ON public.services FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_owner_admin());

DROP POLICY IF EXISTS "Owner manage services" ON public.services;
CREATE POLICY "Owner manage services"
  ON public.services FOR ALL
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS "Public view active slots" ON public.appointment_slots;
CREATE POLICY "Public view active slots"
  ON public.appointment_slots FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_owner_admin());

DROP POLICY IF EXISTS "Owner manage slots" ON public.appointment_slots;
CREATE POLICY "Owner manage slots"
  ON public.appointment_slots FOR ALL
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS "Public view blocked dates" ON public.blocked_slot_dates;
CREATE POLICY "Public view blocked dates"
  ON public.blocked_slot_dates FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Owner manage blocked dates" ON public.blocked_slot_dates;
CREATE POLICY "Owner manage blocked dates"
  ON public.blocked_slot_dates FOR ALL
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS "Public view warranty settings" ON public.warranty_settings;
CREATE POLICY "Public view warranty settings"
  ON public.warranty_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Owner manage warranty settings" ON public.warranty_settings;
CREATE POLICY "Owner manage warranty settings"
  ON public.warranty_settings FOR ALL
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

-- 2. Bookings (HIGHEST PRIVACY: ZERO public SELECT/UPDATE/DELETE)
-- Bookings are submitted through the validated Express API (/api/bookings) using
-- server-side validation, rate limiting, and anti-spam verification before insert.
-- Public callers cannot read or enumerate any booking records.
DROP POLICY IF EXISTS "Owner view all bookings" ON public.bookings;
CREATE POLICY "Owner view all bookings"
  ON public.bookings FOR SELECT
  TO authenticated
  USING (public.is_owner_admin());

DROP POLICY IF EXISTS "Owner update bookings" ON public.bookings;
CREATE POLICY "Owner update bookings"
  ON public.bookings FOR UPDATE
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS "Owner delete bookings" ON public.bookings;
CREATE POLICY "Owner delete bookings"
  ON public.bookings FOR DELETE
  TO authenticated
  USING (public.is_owner_admin());

-- 3. Customer Reviews (Only approved reviews readable publicly; inserts via server validation)
DROP POLICY IF EXISTS "Public view approved reviews" ON public.customer_reviews;
CREATE POLICY "Public view approved reviews"
  ON public.customer_reviews FOR SELECT
  TO anon, authenticated
  USING (is_approved = true OR public.is_owner_admin());

DROP POLICY IF EXISTS "Owner manage reviews" ON public.customer_reviews;
CREATE POLICY "Owner manage reviews"
  ON public.customer_reviews FOR ALL
  TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

-- 4. Admin Users & Audit Logs (Owner Only)
DROP POLICY IF EXISTS "Owner read self" ON public.admin_users;
CREATE POLICY "Owner read self"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (id = auth.uid() AND role = 'owner');

DROP POLICY IF EXISTS "Owner view audit logs" ON public.admin_audit_logs;
CREATE POLICY "Owner view audit logs"
  ON public.admin_audit_logs FOR SELECT
  TO authenticated
  USING (public.is_owner_admin());

DROP POLICY IF EXISTS "Owner insert audit logs" ON public.admin_audit_logs;
CREATE POLICY "Owner insert audit logs"
  ON public.admin_audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner_admin());

-- 5. Private Supabase Storage Bucket for Customer Review Photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'review-photos',
  'review-photos',
  false,
  3145728,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 3145728,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Owner manage review photos in storage" ON storage.objects;
CREATE POLICY "Owner manage review photos in storage"
  ON storage.objects FOR ALL
  TO authenticated
  USING (bucket_id = 'review-photos' AND public.is_owner_admin())
  WITH CHECK (bucket_id = 'review-photos' AND public.is_owner_admin());
