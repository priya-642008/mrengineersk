-- =============================================================================
-- MR ENGINEER — Complete One-Step Supabase Setup Script
-- Combines Migrations 001 (Schema), 002 (RLS & Private Storage), and 003 (Seed)
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> Run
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

-- 4. Blocked Dates / Slot Overrides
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

-- 8. Single Owner-Only Administrator Mapping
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

-- Indexes
CREATE INDEX IF NOT EXISTS idx_categories_division ON public.service_categories(division, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_services_category ON public.services(category_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_bookings_code ON public.bookings(booking_code);
CREATE INDEX IF NOT EXISTS idx_bookings_date_slot ON public.bookings(appointment_date, slot_id) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_bookings_status_created ON public.bookings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_approved ON public.customer_reviews(is_approved, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.admin_audit_logs(created_at DESC);

-- Triggers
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

-- Safe Slot Availability RPC (Does not expose customer PII)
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

-- Owner Admin Helper & RLS Policies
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

ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_slot_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warranty_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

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

-- Private Storage Bucket for Customer Review Photos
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

-- Initial Seed Data (Zero Pricing)
INSERT INTO public.warranty_settings (id, headline, summary, general_terms, claim_process)
VALUES (
  1,
  'Service Warranty Guaranteed',
  'Every mobile repair and home care job performed by MR ENGINEER in Tiruppur carries written service warranty terms confirmed clearly before work begins.',
  'Warranty duration, component coverage, and exclusions vary by repair type and are editable per service by the MR ENGINEER administrator. Physical, liquid, or unauthorized third-party damage after completion is excluded.',
  'Call or WhatsApp 9629422716 with your unique MR ENGINEER Booking ID. Our Tiruppur technician team inspects and resolves covered warranty claims at your doorstep.'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.appointment_slots (slot_label, start_hour, end_hour, max_bookings_per_day, sort_order)
VALUES
  ('09:00 AM - 11:00 AM', 9, 11, 4, 1),
  ('11:00 AM - 01:00 PM', 11, 13, 4, 2),
  ('02:00 PM - 04:00 PM', 14, 16, 4, 3),
  ('04:00 PM - 06:00 PM', 16, 18, 4, 4),
  ('06:00 PM - 08:00 PM', 18, 20, 3, 5)
ON CONFLICT (slot_label) DO NOTHING;

INSERT INTO public.service_categories (division, slug, name, description, sort_order)
VALUES
  ('mobile_care', 'display-and-touch', 'Display & Touch Care', 'Doorstep screen glass, OLED/LCD assembly, and touch calibration for major smartphone brands.', 1),
  ('mobile_care', 'battery-and-charging', 'Battery & Charging Care', 'Safe battery replacement, USB-C/Lightning port servicing, and power IC diagnostics.', 2),
  ('mobile_care', 'audio-camera-software', 'Audio, Camera & Software', 'Earpiece, mic, speaker, camera lens replacement, and OS recovery at your home or office.', 3),
  ('home_care', 'electrical-and-wiring', 'Electrical & Switchboard Care', 'Certified MCB, distribution board, inverter wiring, ceiling fan, and lighting installations.', 1),
  ('home_care', 'ac-and-cooling', 'AC & Cooling Care', 'Split and window AC preventive servicing, airflow diagnostics, and water-leak resolution.', 2),
  ('home_care', 'plumbing-and-appliances', 'Plumbing & Home Appliances', 'Tap, mixer, motor pump, RO purifier, and washing machine doorstep repair & maintenance.', 3)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.services (category_id, slug, name, short_description, includes, warranty_duration, warranty_coverage, warranty_conditions, image_key, sort_order)
SELECT
  c.id,
  v.slug,
  v.name,
  v.short_description,
  v.includes::jsonb,
  v.warranty_duration,
  v.warranty_coverage,
  v.warranty_conditions,
  v.image_key,
  v.sort_order
FROM (
  VALUES
    ('display-and-touch', 'screen-display-replacement', 'Screen & Display Replacement', 'Precision doorstep display module replacement with dust-seal alignment and multi-point touch verification.', '["Display assembly inspection and ESD-safe disassembly","Original-grade frame adhesive resealing","Touch sensitivity, brightness, and True Tone check","Post-repair display test before handover"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers replacement display panel defects and touch dead-zones arising from workmanship.', 'Physical impact cracks, pressure marks, or liquid ingress after handover void warranty.', 'mobile_display', 1),
    ('display-and-touch', 'back-glass-frame-care', 'Back Glass & Frame Restoration', 'Clean removal of shattered rear glass and housing alignment to keep internal components dust-free.', '["Laser-safe rear glass removal","Camera ring and wireless coil inspection","Factory-grade adhesive sealing","Structural frame fitment check"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers adhesive bonding and rear glass fitment integrity.', 'Drop damage or bending after service completion is excluded.', 'mobile_display', 2),
    ('battery-and-charging', 'battery-health-replacement', 'Battery Replacement & Health Check', 'High-cycle battery replacement with thermal sensor check and charging voltage test at your doorstep.', '["Battery cycle & voltage diagnostic","Safe adhesive pull-tab removal","Fresh thermal tape and battery calibration","Fast-charging verification"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers premature battery swell, abnormal drain, or sudden shutdown under normal use.', 'Use of non-standard uncertified chargers or water damage is excluded.', 'mobile_battery', 1),
    ('battery-and-charging', 'charging-port-board-service', 'Charging Port & Sub-Board Care', 'Resolution for loose cables, slow charging, or moisture warnings with connector cleaning or sub-board swap.', '["Microscope pin inspection and ultrasonic cleaning","Sub-board flex and microphone check","Wattage draw test via calibrated meter","Moisture seal inspection"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers charging port connectivity and sub-board solder joints serviced by MR ENGINEER.', 'Physical port pin breakage from forced cable insertion is excluded.', 'mobile_battery', 2),
    ('audio-camera-software', 'speaker-mic-audio-care', 'Speaker, Earpiece & Mic Servicing', 'Clear call audio restoration by cleaning acoustic meshes or replacing faulty speaker and microphone modules.', '["Acoustic mesh deep cleaning","Bottom loudspeaker and earpiece testing","Primary & noise-cancelling mic check","Voice recording clarity test"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers replaced audio transducer components and acoustic seal work.', 'Dust clogging from industrial lint environments or water ingress is excluded.', 'mobile_display', 3),
    ('audio-camera-software', 'camera-lens-software-recovery', 'Camera Glass, Sensor & Software Fix', 'Focus calibration, sapphire lens glass replacement, and data-safe software boot troubleshooting.', '["Rear camera glass replacement without dust","OIS focus and flash verification","Boot-loop & OS update troubleshooting","Storage health and backup guidance"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers lens glass seal and software stability for the addressed fault.', 'User-initiated rooting, unauthorized firmware flashing, or impact damage excluded.', 'mobile_battery', 3),
    ('electrical-and-wiring', 'switchboard-mcb-diagnostics', 'Switchboard, MCB & Wiring Repair', 'Safe home electrical fault tracing, modular switch replacement, and MCB/RCCB tripping diagnostics.', '["Digital clamp-meter load check","MCB, RCCB, and distribution board inspection","Burnt socket or regulator replacement","Earthing continuity verification"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers workmanship on replaced switches, sockets, and breaker terminations.', 'External utility grid voltage surges or overloaded appliance faults excluded.', 'home_electrical', 1),
    ('electrical-and-wiring', 'fan-inverter-lighting-install', 'Ceiling Fan, Inverter & Lighting Care', 'Balanced ceiling fan mounting, home inverter connection check, and LED fixture installation.', '["Capacitor and regulator speed fix","Inverter backup changeover testing","Wall/ceiling fixture secure mounting","Clean wiring dress-up"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers installation alignment, wiring joints, and replaced capacitors.', 'Manufacturer internal motor coil burnouts from high-voltage spikes excluded.', 'home_electrical', 2),
    ('ac-and-cooling', 'split-window-ac-service', 'Split & Window AC Deep Servicing', 'Jet-wash indoor coil cleaning, drain line flushing, and cooling airflow check for Tiruppur homes.', '["Filter, evaporator coil, and blower wash","Condensate drain line pressure flush","Outdoor condenser fin cleaning","Supply air temperature & amp check"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers drain-line water leak recurrence and servicing workmanship.', 'Compressor electrical failure or pre-existing refrigerant coil pinholes excluded.', 'home_appliance', 1),
    ('ac-and-cooling', 'ac-cooling-gas-pcb-check', 'AC Cooling Diagnostic & PCB Care', 'Systematic inspection for low cooling, outdoor unit tripping, sensor faults, and indoor PCB issues.', '["Nitrogen pressure & flare joint leak check","Thermistor and capacitor testing","PCB relay inspection","Final cooling cycle stabilization"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers repaired flare joints, sensors, and serviced PCB components.', 'Severe corrosion in coastal/chemical environments or voltage fluctuations excluded.', 'home_appliance', 2),
    ('plumbing-and-appliances', 'tap-leak-plumbing-maintenance', 'Tap, Mixer & Pipe Leak Maintenance', 'Prompt doorstep replacement of leaking cartridges, angle valves, flush tanks, and bathroom fittings.', '["Ceramic cartridge & spindle replacement","Angle cock and flexible hose swap","Concealed flush tank servicing","Water pressure leak check"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers joint sealing and replaced valves against drips or weeping.', 'Concealed wall pipe cracks not serviced during the visit are excluded.', 'home_appliance', 3),
    ('plumbing-and-appliances', 'washing-machine-ro-service', 'Washing Machine & RO Purifier Care', 'Drain pump cleaning, inlet valve check, spin vibration balancing, and domestic RO filter servicing.', '["Inlet solenoid and drain filter cleaning","Drum shock-damper & spin inspection","RO TDS check and sediment filter service","Leakage & electrical earthing check"]', 'Editable by Admin (Confirmed on Service Card)', 'Covers replaced valves, hoses, and servicing workmanship.', 'Hard-water scaling beyond standard filter life or physical transit damage excluded.', 'home_electrical', 3)
) AS v(cat_slug, slug, name, short_description, includes, warranty_duration, warranty_coverage, warranty_conditions, image_key, sort_order)
JOIN public.service_categories c ON c.slug = v.cat_slug
ON CONFLICT (slug) DO NOTHING;
