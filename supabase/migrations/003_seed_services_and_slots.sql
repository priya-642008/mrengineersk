-- =============================================================================
-- MR ENGINEER — Migration 003: Initial Services, Slots & Editable Warranty
-- Note: Zero pricing anywhere. All warranty terms & descriptions are editable
-- by the owner administrator in the Admin Dashboard.
-- =============================================================================

INSERT INTO public.warranty_settings (id, headline, summary, general_terms, claim_process)
VALUES (
  1,
  'Service Warranty Guaranteed',
  'Every mobile repair and home care job performed by MR ENGINEER in Tiruppur carries written service warranty terms confirmed clearly before work begins.',
  'Warranty duration, component coverage, and exclusions vary by repair type and are editable per service by the MR ENGINEER administrator. Physical, liquid, or unauthorized third-party damage after completion is excluded.',
  'Call or WhatsApp 9629422716 with your unique MR ENGINEER Booking ID. Our Tiruppur technician team inspects and resolves covered warranty claims at your doorstep.'
)
ON CONFLICT (id) DO NOTHING;

-- Appointment Slots (Preserved slot structure)
INSERT INTO public.appointment_slots (slot_label, start_hour, end_hour, max_bookings_per_day, sort_order)
VALUES
  ('09:00 AM - 11:00 AM', 9, 11, 4, 1),
  ('11:00 AM - 01:00 PM', 11, 13, 4, 2),
  ('02:00 PM - 04:00 PM', 14, 16, 4, 3),
  ('04:00 PM - 06:00 PM', 16, 18, 4, 4),
  ('06:00 PM - 08:00 PM', 18, 20, 3, 5)
ON CONFLICT (slot_label) DO NOTHING;

-- Service Categories
INSERT INTO public.service_categories (division, slug, name, description, sort_order)
VALUES
  ('mobile_care', 'display-and-touch', 'Display & Touch Care', 'Doorstep screen glass, OLED/LCD assembly, and touch calibration for major smartphone brands.', 1),
  ('mobile_care', 'battery-and-charging', 'Battery & Charging Care', 'Safe battery replacement, USB-C/Lightning port servicing, and power IC diagnostics.', 2),
  ('mobile_care', 'audio-camera-software', 'Audio, Camera & Software', 'Earpiece, mic, speaker, camera lens replacement, and OS recovery at your home or office.', 3),
  ('home_care', 'electrical-and-wiring', 'Electrical & Switchboard Care', 'Certified MCB, distribution board, inverter wiring, ceiling fan, and lighting installations.', 1),
  ('home_care', 'ac-and-cooling', 'AC & Cooling Care', 'Split and window AC preventive servicing, airflow diagnostics, and water-leak resolution.', 2),
  ('home_care', 'plumbing-and-appliances', 'Plumbing & Home Appliances', 'Tap, mixer, motor pump, RO purifier, and washing machine doorstep repair & maintenance.', 3)
ON CONFLICT (slug) DO NOTHING;

-- Services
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
