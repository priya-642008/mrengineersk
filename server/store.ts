import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminAuditLog,
  AppointmentSlot,
  BlockedSlotDate,
  BookingRecord,
  BookingStatus,
  CustomerReview,
  ServiceCategory,
  ServiceDivision,
  ServiceItem,
  SlotAvailability,
  SystemHealth,
  WarrantySettings,
} from '../src/types/domain.ts';
import {
  buildTotpUri,
  generateTotpSecret,
  hashPassword,
  verifyPassword,
  verifyTotpCode,
} from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const PRIVATE_PHOTO_DIR = path.resolve(DATA_DIR, 'private_review_photos');
const SQLITE_PATH = path.resolve(DATA_DIR, 'mr_engineer_preview.db');

export interface PublicCatalogResponse {
  categories: ServiceCategory[];
  services: ServiceItem[];
  warrantySettings: WarrantySettings;
}

export interface AdminBootstrapState {
  mode: 'supabase' | 'local_preview';
  needsInitialSetup: boolean;
  ownerEmailHint?: string;
  mfaEnabled: boolean;
}

function getSupabaseClients(): {
  configured: boolean;
  adminClient: SupabaseClient | null;
  authClient: SupabaseClient | null;
} {
  const url = process.env.SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  if (!url || !serviceKey || !anonKey) {
    return { configured: false, adminClient: null, authClient: null };
  }
  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { configured: true, adminClient, authClient };
}

function generateBookingCode(dateStr: string): string {
  const compact = dateStr.replace(/-/g, '');
  const rand = crypto.randomInt(1000, 9999);
  return `MRE-${compact}-${rand}`;
}

function resolvePrivatePhotoPath(filename: string): string {
  const safeName = path.basename(filename);
  const resolved = path.resolve(PRIVATE_PHOTO_DIR, safeName);
  if (!resolved.startsWith(PRIVATE_PHOTO_DIR + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

class LocalPreviewDatabase {
  private db: DatabaseSync;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(PRIVATE_PHOTO_DIR, { recursive: true });
    this.db = new DatabaseSync(SQLITE_PATH);
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS service_categories (
        id TEXT PRIMARY KEY,
        division TEXT NOT NULL CHECK (division IN ('mobile_care', 'home_care')),
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS services (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL REFERENCES service_categories(id) ON DELETE CASCADE,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        short_description TEXT NOT NULL,
        includes TEXT NOT NULL,
        warranty_duration TEXT NOT NULL,
        warranty_coverage TEXT NOT NULL,
        warranty_conditions TEXT NOT NULL,
        image_key TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS appointment_slots (
        id TEXT PRIMARY KEY,
        slot_label TEXT NOT NULL UNIQUE,
        start_hour INTEGER NOT NULL,
        end_hour INTEGER NOT NULL,
        max_bookings_per_day INTEGER NOT NULL DEFAULT 4,
        is_active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS blocked_slot_dates (
        id TEXT PRIMARY KEY,
        blocked_date TEXT NOT NULL,
        slot_id TEXT REFERENCES appointment_slots(id) ON DELETE CASCADE,
        reason TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (blocked_date, slot_id)
      );

      CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY,
        booking_code TEXT NOT NULL UNIQUE,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address TEXT NOT NULL,
        division TEXT NOT NULL,
        category_id TEXT NOT NULL REFERENCES service_categories(id),
        service_id TEXT NOT NULL REFERENCES services(id),
        category_name TEXT NOT NULL,
        service_name TEXT NOT NULL,
        warranty_snapshot TEXT NOT NULL,
        appointment_date TEXT NOT NULL,
        slot_id TEXT NOT NULL REFERENCES appointment_slots(id),
        appointment_slot TEXT NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'COD',
        status TEXT NOT NULL DEFAULT 'pending',
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customer_reviews (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        locality TEXT NOT NULL,
        division TEXT,
        service_name TEXT,
        rating INTEGER NOT NULL,
        feedback TEXT NOT NULL,
        photo_path TEXT,
        consent_given INTEGER NOT NULL,
        is_approved INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        approved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS warranty_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        headline TEXT NOT NULL,
        summary TEXT NOT NULL,
        general_terms TEXT NOT NULL,
        claim_process TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS owner_admin (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        totp_secret TEXT,
        totp_enabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        admin_email TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT,
        details TEXT NOT NULL,
        ip_address TEXT,
        created_at TEXT NOT NULL
      );
    `);
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();
    const warrantyCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM warranty_settings')
      .get() as { cnt: number };
    if (warrantyCount.cnt === 0) {
      this.db
        .prepare(
          `INSERT INTO warranty_settings (id, headline, summary, general_terms, claim_process, updated_at)
           VALUES (1, ?, ?, ?, ?, ?)`
        )
        .run(
          'Service Warranty Guaranteed',
          'Every mobile repair and home care job performed by MR ENGINEER in Tiruppur carries written service warranty terms confirmed clearly before work begins.',
          'Warranty duration, component coverage, and exclusions vary by repair type and are editable per service by the MR ENGINEER administrator. Physical, liquid, or unauthorized third-party damage after completion is excluded.',
          'Call or WhatsApp 9629422716 with your unique MR ENGINEER Booking ID. Our Tiruppur technician team inspects and resolves covered warranty claims at your doorstep.',
          now
        );
    }

    const slotCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM appointment_slots')
      .get() as { cnt: number };
    if (slotCount.cnt === 0) {
      const slots = [
        ['09:00 AM - 11:00 AM', 9, 11, 4, 1],
        ['11:00 AM - 01:00 PM', 11, 13, 4, 2],
        ['02:00 PM - 04:00 PM', 14, 16, 4, 3],
        ['04:00 PM - 06:00 PM', 16, 18, 4, 4],
        ['06:00 PM - 08:00 PM', 18, 20, 3, 5],
      ] as const;
      const insertSlot = this.db.prepare(
        `INSERT INTO appointment_slots (id, slot_label, start_hour, end_hour, max_bookings_per_day, is_active, sort_order)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      );
      for (const [label, sh, eh, cap, order] of slots) {
        insertSlot.run(crypto.randomUUID(), label, sh, eh, cap, order);
      }
    }

    const catCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM service_categories')
      .get() as { cnt: number };
    if (catCount.cnt === 0) {
      const categories = [
        [
          'mobile_care',
          'display-and-touch',
          'Display & Touch Care',
          'Doorstep screen glass, OLED/LCD assembly, and touch calibration for major smartphone brands.',
          1,
        ],
        [
          'mobile_care',
          'battery-and-charging',
          'Battery & Charging Care',
          'Safe battery replacement, USB-C/Lightning port servicing, and power IC diagnostics.',
          2,
        ],
        [
          'mobile_care',
          'audio-camera-software',
          'Audio, Camera & Software',
          'Earpiece, mic, speaker, camera lens replacement, and OS recovery at your home or office.',
          3,
        ],
        [
          'home_care',
          'electrical-and-wiring',
          'Electrical & Switchboard Care',
          'Certified MCB, distribution board, inverter wiring, ceiling fan, and lighting installations.',
          1,
        ],
        [
          'home_care',
          'ac-and-cooling',
          'AC & Cooling Care',
          'Split and window AC preventive servicing, airflow diagnostics, and water-leak resolution.',
          2,
        ],
        [
          'home_care',
          'plumbing-and-appliances',
          'Plumbing & Home Appliances',
          'Tap, mixer, motor pump, RO purifier, and washing machine doorstep repair & maintenance.',
          3,
        ],
      ] as const;

      const catIds = new Map<string, string>();
      const insertCat = this.db.prepare(
        `INSERT INTO service_categories (id, division, slug, name, description, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
      );
      for (const [division, slug, name, desc, order] of categories) {
        const id = crypto.randomUUID();
        catIds.set(slug, id);
        insertCat.run(id, division, slug, name, desc, order, now, now);
      }

      const services = [
        [
          'display-and-touch',
          'screen-display-replacement',
          'Screen & Display Replacement',
          'Precision doorstep display module replacement with dust-seal alignment and multi-point touch verification.',
          [
            'Display assembly inspection and ESD-safe disassembly',
            'Original-grade frame adhesive resealing',
            'Touch sensitivity, brightness, and True Tone check',
            'Post-repair display test before handover',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers replacement display panel defects and touch dead-zones arising from workmanship.',
          'Physical impact cracks, pressure marks, or liquid ingress after handover void warranty.',
          'mobile_display',
          1,
        ],
        [
          'display-and-touch',
          'back-glass-frame-care',
          'Back Glass & Frame Restoration',
          'Clean removal of shattered rear glass and housing alignment to keep internal components dust-free.',
          [
            'Laser-safe rear glass removal',
            'Camera ring and wireless coil inspection',
            'Factory-grade adhesive sealing',
            'Structural frame fitment check',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers adhesive bonding and rear glass fitment integrity.',
          'Drop damage or bending after service completion is excluded.',
          'mobile_display',
          2,
        ],
        [
          'battery-and-charging',
          'battery-health-replacement',
          'Battery Replacement & Health Check',
          'High-cycle battery replacement with thermal sensor check and charging voltage test at your doorstep.',
          [
            'Battery cycle & voltage diagnostic',
            'Safe adhesive pull-tab removal',
            'Fresh thermal tape and battery calibration',
            'Fast-charging verification',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers premature battery swell, abnormal drain, or sudden shutdown under normal use.',
          'Use of non-standard uncertified chargers or water damage is excluded.',
          'mobile_battery',
          1,
        ],
        [
          'battery-and-charging',
          'charging-port-board-service',
          'Charging Port & Sub-Board Care',
          'Resolution for loose cables, slow charging, or moisture warnings with connector cleaning or sub-board swap.',
          [
            'Microscope pin inspection and ultrasonic cleaning',
            'Sub-board flex and microphone check',
            'Wattage draw test via calibrated meter',
            'Moisture seal inspection',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers charging port connectivity and sub-board solder joints serviced by MR ENGINEER.',
          'Physical port pin breakage from forced cable insertion is excluded.',
          'mobile_battery',
          2,
        ],
        [
          'audio-camera-software',
          'speaker-mic-audio-care',
          'Speaker, Earpiece & Mic Servicing',
          'Clear call audio restoration by cleaning acoustic meshes or replacing faulty speaker and microphone modules.',
          [
            'Acoustic mesh deep cleaning',
            'Bottom loudspeaker and earpiece testing',
            'Primary & noise-cancelling mic check',
            'Voice recording clarity test',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers replaced audio transducer components and acoustic seal work.',
          'Dust clogging from industrial lint environments or water ingress is excluded.',
          'mobile_display',
          3,
        ],
        [
          'audio-camera-software',
          'camera-lens-software-recovery',
          'Camera Glass, Sensor & Software Fix',
          'Focus calibration, sapphire lens glass replacement, and data-safe software boot troubleshooting.',
          [
            'Rear camera glass replacement without dust',
            'OIS focus and flash verification',
            'Boot-loop & OS update troubleshooting',
            'Storage health and backup guidance',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers lens glass seal and software stability for the addressed fault.',
          'User-initiated rooting, unauthorized firmware flashing, or impact damage excluded.',
          'mobile_battery',
          3,
        ],
        [
          'electrical-and-wiring',
          'switchboard-mcb-diagnostics',
          'Switchboard, MCB & Wiring Repair',
          'Safe home electrical fault tracing, modular switch replacement, and MCB/RCCB tripping diagnostics.',
          [
            'Digital clamp-meter load check',
            'MCB, RCCB, and distribution board inspection',
            'Burnt socket or regulator replacement',
            'Earthing continuity verification',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers workmanship on replaced switches, sockets, and breaker terminations.',
          'External utility grid voltage surges or overloaded appliance faults excluded.',
          'home_electrical',
          1,
        ],
        [
          'electrical-and-wiring',
          'fan-inverter-lighting-install',
          'Ceiling Fan, Inverter & Lighting Care',
          'Balanced ceiling fan mounting, home inverter connection check, and LED fixture installation.',
          [
            'Capacitor and regulator speed fix',
            'Inverter backup changeover testing',
            'Wall/ceiling fixture secure mounting',
            'Clean wiring dress-up',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers installation alignment, wiring joints, and replaced capacitors.',
          'Manufacturer internal motor coil burnouts from high-voltage spikes excluded.',
          'home_electrical',
          2,
        ],
        [
          'ac-and-cooling',
          'split-window-ac-service',
          'Split & Window AC Deep Servicing',
          'Jet-wash indoor coil cleaning, drain line flushing, and cooling airflow check for Tiruppur homes.',
          [
            'Filter, evaporator coil, and blower wash',
            'Condensate drain line pressure flush',
            'Outdoor condenser fin cleaning',
            'Supply air temperature & amp check',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers drain-line water leak recurrence and servicing workmanship.',
          'Compressor electrical failure or pre-existing refrigerant coil pinholes excluded.',
          'home_appliance',
          1,
        ],
        [
          'ac-and-cooling',
          'ac-cooling-gas-pcb-check',
          'AC Cooling Diagnostic & PCB Care',
          'Systematic inspection for low cooling, outdoor unit tripping, sensor faults, and indoor PCB issues.',
          [
            'Nitrogen pressure & flare joint leak check',
            'Thermistor and capacitor testing',
            'PCB relay inspection',
            'Final cooling cycle stabilization',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers repaired flare joints, sensors, and serviced PCB components.',
          'Severe corrosion in coastal/chemical environments or voltage fluctuations excluded.',
          'home_appliance',
          2,
        ],
        [
          'plumbing-and-appliances',
          'tap-leak-plumbing-maintenance',
          'Tap, Mixer & Pipe Leak Maintenance',
          'Prompt doorstep replacement of leaking cartridges, angle valves, flush tanks, and bathroom fittings.',
          [
            'Ceramic cartridge & spindle replacement',
            'Angle cock and flexible hose swap',
            'Concealed flush tank servicing',
            'Water pressure leak check',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers joint sealing and replaced valves against drips or weeping.',
          'Concealed wall pipe cracks not serviced during the visit are excluded.',
          'home_appliance',
          3,
        ],
        [
          'plumbing-and-appliances',
          'washing-machine-ro-service',
          'Washing Machine & RO Purifier Care',
          'Drain pump cleaning, inlet valve check, spin vibration balancing, and domestic RO filter servicing.',
          [
            'Inlet solenoid and drain filter cleaning',
            'Drum shock-damper & spin inspection',
            'RO TDS check and sediment filter service',
            'Leakage & electrical earthing check',
          ],
          'Editable by Admin (Confirmed on Service Card)',
          'Covers replaced valves, hoses, and servicing workmanship.',
          'Hard-water scaling beyond standard filter life or physical transit damage excluded.',
          'home_electrical',
          3,
        ],
      ] as const;

      const insertSvc = this.db.prepare(
        `INSERT INTO services (
          id, category_id, slug, name, short_description, includes,
          warranty_duration, warranty_coverage, warranty_conditions,
          image_key, sort_order, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      );
      for (const [
        catSlug,
        slug,
        name,
        shortDesc,
        includes,
        wDur,
        wCov,
        wCond,
        imgKey,
        order,
      ] of services) {
        const catId = catIds.get(catSlug);
        if (!catId) continue;
        insertSvc.run(
          crypto.randomUUID(),
          catId,
          slug,
          name,
          shortDesc,
          JSON.stringify(includes),
          wDur,
          wCov,
          wCond,
          imgKey,
          order,
          now,
          now
        );
      }
    }
  }

  getConnection(): DatabaseSync {
    return this.db;
  }
}

let previewDbSingleton: LocalPreviewDatabase | null = null;
function getLocalDb(): DatabaseSync {
  if (!previewDbSingleton) {
    previewDbSingleton = new LocalPreviewDatabase();
  }
  return previewDbSingleton.getConnection();
}

function mapSqliteCategory(row: Record<string, unknown>): ServiceCategory {
  return {
    id: String(row.id),
    division: row.division as ServiceDivision,
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description),
    sort_order: Number(row.sort_order),
    is_active: Boolean(row.is_active),
  };
}

function mapSqliteService(row: Record<string, unknown>): ServiceItem {
  let includes: string[] = [];
  try {
    const parsed = JSON.parse(String(row.includes || '[]'));
    if (Array.isArray(parsed)) includes = parsed.map(String);
  } catch {
    includes = [];
  }
  return {
    id: String(row.id),
    category_id: String(row.category_id),
    slug: String(row.slug),
    name: String(row.name),
    short_description: String(row.short_description),
    includes,
    warranty_duration: String(row.warranty_duration),
    warranty_coverage: String(row.warranty_coverage),
    warranty_conditions: String(row.warranty_conditions),
    image_key: row.image_key ? String(row.image_key) : null,
    sort_order: Number(row.sort_order),
    is_active: Boolean(row.is_active),
  };
}

export async function getSystemHealth(): Promise<SystemHealth> {
  const { configured, adminClient } = getSupabaseClients();
  const turnstileEnabled = Boolean(
    process.env.TURNSTILE_SECRET_KEY && process.env.VITE_TURNSTILE_SITE_KEY
  );

  if (!configured || !adminClient) {
    getLocalDb();
    return {
      ok: true,
      storageMode: 'local_preview',
      supabaseConfigured: false,
      databaseConnected: false,
      turnstileEnabled,
      message:
        'Supabase credentials are not configured yet. Running in isolated local preview storage. Configure SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY after running the SQL migrations.',
    };
  }

  try {
    const { error } = await adminClient
      .from('warranty_settings')
      .select('id')
      .limit(1);
    if (error) {
      return {
        ok: false,
        storageMode: 'supabase',
        supabaseConfigured: true,
        databaseConnected: false,
        turnstileEnabled,
        message: `Supabase credentials found, but schema verification failed: ${error.message}`,
      };
    }
    return {
      ok: true,
      storageMode: 'supabase',
      supabaseConfigured: true,
      databaseConnected: true,
      turnstileEnabled,
      message: 'Verified connection to Supabase PostgreSQL & private Storage.',
    };
  } catch {
    return {
      ok: false,
      storageMode: 'supabase',
      supabaseConfigured: true,
      databaseConnected: false,
      turnstileEnabled,
      message: 'Unable to reach Supabase project. Check SUPABASE_URL and network access.',
    };
  }
}

export async function getPublicCatalog(includeInactive = false): Promise<PublicCatalogResponse> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    let catQuery = adminClient
      .from('service_categories')
      .select('*')
      .order('sort_order', { ascending: true });
    let svcQuery = adminClient
      .from('services')
      .select('*')
      .order('sort_order', { ascending: true });

    if (!includeInactive) {
      catQuery = catQuery.eq('is_active', true);
      svcQuery = svcQuery.eq('is_active', true);
    }

    const [catsRes, svcsRes, warRes] = await Promise.all([
      catQuery,
      svcQuery,
      adminClient.from('warranty_settings').select('*').eq('id', 1).single(),
    ]);
    if (catsRes.error) throw new Error(catsRes.error.message);
    if (svcsRes.error) throw new Error(svcsRes.error.message);
    if (warRes.error) throw new Error(warRes.error.message);

    return {
      categories: (catsRes.data || []) as ServiceCategory[],
      services: (svcsRes.data || []).map((s) => ({
        ...s,
        includes: Array.isArray(s.includes) ? s.includes : [],
      })) as ServiceItem[],
      warrantySettings: warRes.data as WarrantySettings,
    };
  }

  const db = getLocalDb();
  const catRows = db
    .prepare(
      includeInactive
        ? 'SELECT * FROM service_categories ORDER BY sort_order ASC, name ASC'
        : 'SELECT * FROM service_categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC'
    )
    .all() as Record<string, unknown>[];
  const svcRows = db
    .prepare(
      includeInactive
        ? 'SELECT * FROM services ORDER BY sort_order ASC, name ASC'
        : 'SELECT * FROM services WHERE is_active = 1 ORDER BY sort_order ASC, name ASC'
    )
    .all() as Record<string, unknown>[];
  const warRow = db
    .prepare('SELECT * FROM warranty_settings WHERE id = 1')
    .get() as unknown as WarrantySettings;

  return {
    categories: catRows.map(mapSqliteCategory),
    services: svcRows.map(mapSqliteService),
    warrantySettings: warRow,
  };
}

export async function getSlotAvailabilityForDate(dateStr: string): Promise<SlotAvailability[]> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { data, error } = await adminClient.rpc('get_slot_availability', {
      target_date: dateStr,
    });
    if (error) throw new Error(error.message);
    return (data || []) as SlotAvailability[];
  }

  const db = getLocalDb();
  const rows = db
    .prepare(
      `
      SELECT
        s.id AS slot_id,
        s.slot_label,
        s.start_hour,
        s.end_hour,
        s.max_bookings_per_day,
        COUNT(b.id) AS booked_count,
        MAX(0, s.max_bookings_per_day - COUNT(b.id)) AS remaining_count,
        EXISTS (
          SELECT 1 FROM blocked_slot_dates blk
          WHERE blk.blocked_date = ?
            AND (blk.slot_id IS NULL OR blk.slot_id = s.id)
        ) AS is_blocked
      FROM appointment_slots s
      LEFT JOIN bookings b
        ON b.slot_id = s.id
        AND b.appointment_date = ?
        AND b.status <> 'cancelled'
      WHERE s.is_active = 1
      GROUP BY s.id, s.slot_label, s.start_hour, s.end_hour, s.max_bookings_per_day, s.sort_order
      ORDER BY s.sort_order ASC, s.start_hour ASC
    `
    )
    .all(dateStr, dateStr) as Record<string, unknown>[];

  return rows.map((r) => ({
    slot_id: String(r.slot_id),
    slot_label: String(r.slot_label),
    start_hour: Number(r.start_hour),
    end_hour: Number(r.end_hour),
    max_bookings_per_day: Number(r.max_bookings_per_day),
    booked_count: Number(r.booked_count),
    remaining_count: Number(r.remaining_count),
    is_blocked: Boolean(r.is_blocked),
  }));
}

export interface CreateBookingInput {
  customer_name: string;
  phone: string;
  address: string;
  category_id: string;
  service_id: string;
  appointment_date: string;
  slot_id: string;
  notes?: string;
}

export interface PublicBookingConfirmation {
  booking_code: string;
  category_name: string;
  service_name: string;
  appointment_date: string;
  appointment_slot: string;
  warranty_snapshot: string;
  payment_method: 'COD';
  status: BookingStatus;
}

export async function createBooking(
  input: CreateBookingInput
): Promise<PublicBookingConfirmation> {
  const catalog = await getPublicCatalog(false);
  const category = catalog.categories.find((c) => c.id === input.category_id);
  if (!category) {
    throw new Error('Selected service category is unavailable.');
  }
  const service = catalog.services.find(
    (s) => s.id === input.service_id && s.category_id === category.id
  );
  if (!service) {
    throw new Error('Selected service is unavailable in this category.');
  }

  const slots = await getSlotAvailabilityForDate(input.appointment_date);
  const chosenSlot = slots.find((s) => s.slot_id === input.slot_id);
  if (!chosenSlot) {
    throw new Error('Selected appointment slot is invalid or inactive.');
  }
  if (chosenSlot.is_blocked || chosenSlot.remaining_count <= 0) {
    throw new Error(
      'This appointment slot is full or unavailable for the selected date. Please pick another slot.'
    );
  }

  const warrantySnapshot = `${service.warranty_duration} | Coverage: ${service.warranty_coverage} | Conditions: ${service.warranty_conditions}`;

  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    let inserted: BookingRecord | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const bookingCode = generateBookingCode(input.appointment_date);
      const { data, error } = await adminClient
        .from('bookings')
        .insert({
          booking_code: bookingCode,
          customer_name: input.customer_name,
          phone: input.phone,
          address: input.address,
          division: category.division,
          category_id: category.id,
          service_id: service.id,
          category_name: category.name,
          service_name: service.name,
          warranty_snapshot: warrantySnapshot,
          appointment_date: input.appointment_date,
          slot_id: chosenSlot.slot_id,
          appointment_slot: chosenSlot.slot_label,
          payment_method: 'COD',
          status: 'pending',
          notes: input.notes || null,
        })
        .select('*')
        .single();
      if (!error && data) {
        inserted = data as BookingRecord;
        break;
      }
      if (error && !error.message.toLowerCase().includes('unique')) {
        throw new Error(error.message);
      }
    }
    if (!inserted) throw new Error('Unable to generate unique booking ID. Please retry.');

    return {
      booking_code: inserted.booking_code,
      category_name: inserted.category_name,
      service_name: inserted.service_name,
      appointment_date: inserted.appointment_date,
      appointment_slot: inserted.appointment_slot,
      warranty_snapshot: inserted.warranty_snapshot,
      payment_method: 'COD',
      status: inserted.status,
    };
  }

  const db = getLocalDb();
  const bookingCode = generateBookingCode(input.appointment_date);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO bookings (
      id, booking_code, customer_name, phone, address, division,
      category_id, service_id, category_name, service_name, warranty_snapshot,
      appointment_date, slot_id, appointment_slot, payment_method, status, notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COD', 'pending', ?, ?, ?)`
  ).run(
    id,
    bookingCode,
    input.customer_name,
    input.phone,
    input.address,
    category.division,
    category.id,
    service.id,
    category.name,
    service.name,
    warrantySnapshot,
    input.appointment_date,
    chosenSlot.slot_id,
    chosenSlot.slot_label,
    input.notes || null,
    now,
    now
  );

  return {
    booking_code: bookingCode,
    category_name: category.name,
    service_name: service.name,
    appointment_date: input.appointment_date,
    appointment_slot: chosenSlot.slot_label,
    warranty_snapshot: warrantySnapshot,
    payment_method: 'COD',
    status: 'pending',
  };
}

// -----------------------------------------------------------------------------
// Customer Reviews & Private Photo Storage
// -----------------------------------------------------------------------------

export async function getApprovedReviews(): Promise<CustomerReview[]> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { data, error } = await adminClient
      .from('customer_reviews')
      .select('*')
      .eq('is_approved', true)
      .order('approved_at', { ascending: false });
    if (error) throw new Error(error.message);

    const rows = (data || []) as CustomerReview[];
    const withUrls = await Promise.all(
      rows.map(async (r) => {
        if (!r.photo_path) return { ...r, photo_url: null };
        const signed = await adminClient.storage
          .from('review-photos')
          .createSignedUrl(r.photo_path, 600);
        return {
          ...r,
          photo_url: signed.data?.signedUrl || null,
        };
      })
    );
    return withUrls;
  }

  const db = getLocalDb();
  const rows = db
    .prepare(
      `SELECT id, display_name, locality, division, service_name, rating, feedback,
              photo_path, consent_given, is_approved, created_at, approved_at
       FROM customer_reviews
       WHERE is_approved = 1
       ORDER BY approved_at DESC, created_at DESC`
    )
    .all() as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.id),
    display_name: String(r.display_name),
    locality: String(r.locality),
    division: (r.division as ServiceDivision) || null,
    service_name: r.service_name ? String(r.service_name) : null,
    rating: Number(r.rating),
    feedback: String(r.feedback),
    photo_path: r.photo_path ? String(r.photo_path) : null,
    photo_url: r.photo_path ? `/api/reviews/photo/${String(r.id)}` : null,
    consent_given: Boolean(r.consent_given),
    is_approved: Boolean(r.is_approved),
    created_at: String(r.created_at),
    approved_at: r.approved_at ? String(r.approved_at) : null,
  }));
}

export async function createCustomerReview(params: {
  display_name: string;
  locality: string;
  division: ServiceDivision | null;
  service_name: string | null;
  rating: number;
  feedback: string;
  consent_given: boolean;
  photo?: {
    buffer: Buffer;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    extension: 'jpg' | 'png' | 'webp';
  };
}): Promise<{ id: string }> {
  const reviewId = crypto.randomUUID();
  let photoPath: string | null = null;

  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    if (params.photo) {
      const fileName = `${reviewId}-${crypto.randomBytes(6).toString('hex')}.${params.photo.extension}`;
      const storagePath = `submissions/${fileName}`;
      const { error: uploadErr } = await adminClient.storage
        .from('review-photos')
        .upload(storagePath, params.photo.buffer, {
          contentType: params.photo.mimeType,
          upsert: false,
        });
      if (uploadErr) {
        throw new Error(`Photo upload failed: ${uploadErr.message}`);
      }
      photoPath = storagePath;
    }

    const { error } = await adminClient.from('customer_reviews').insert({
      id: reviewId,
      display_name: params.display_name,
      locality: params.locality,
      division: params.division,
      service_name: params.service_name,
      rating: params.rating,
      feedback: params.feedback,
      photo_path: photoPath,
      consent_given: params.consent_given,
      is_approved: false,
    });
    if (error) throw new Error(error.message);
    return { id: reviewId };
  }

  if (params.photo) {
    const fileName = `${reviewId}-${crypto.randomBytes(6).toString('hex')}.${params.photo.extension}`;
    const targetPath = resolvePrivatePhotoPath(fileName);
    fs.writeFileSync(targetPath, params.photo.buffer);
    photoPath = fileName;
  }

  const db = getLocalDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO customer_reviews (
      id, display_name, locality, division, service_name, rating, feedback,
      photo_path, consent_given, is_approved, created_at, approved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL)`
  ).run(
    reviewId,
    params.display_name,
    params.locality,
    params.division,
    params.service_name,
    params.rating,
    params.feedback,
    photoPath,
    params.consent_given ? 1 : 0,
    now
  );
  return { id: reviewId };
}

export async function getPrivateReviewPhotoStream(
  reviewId: string,
  requireApproved: boolean
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    let query = adminClient
      .from('customer_reviews')
      .select('photo_path, is_approved')
      .eq('id', reviewId);
    if (requireApproved) query = query.eq('is_approved', true);
    const { data, error } = await query.single();
    if (error || !data || !data.photo_path) return null;

    const dl = await adminClient.storage.from('review-photos').download(data.photo_path);
    if (dl.error || !dl.data) return null;
    const arrayBuf = await dl.data.arrayBuffer();
    const ext = path.extname(data.photo_path).toLowerCase();
    const mimeType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return { buffer: Buffer.from(arrayBuf), mimeType };
  }

  const db = getLocalDb();
  const row = db
    .prepare(
      requireApproved
        ? 'SELECT photo_path FROM customer_reviews WHERE id = ? AND is_approved = 1'
        : 'SELECT photo_path FROM customer_reviews WHERE id = ?'
    )
    .get(reviewId) as { photo_path?: string } | undefined;
  if (!row || !row.photo_path) return null;

  const fullPath = resolvePrivatePhotoPath(row.photo_path);
  if (!fs.existsSync(fullPath)) return null;
  const ext = path.extname(fullPath).toLowerCase();
  const mimeType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { buffer: fs.readFileSync(fullPath), mimeType };
}

// -----------------------------------------------------------------------------
// Owner-Only Admin Authentication & Setup
// -----------------------------------------------------------------------------

export async function getAdminBootstrapState(): Promise<AdminBootstrapState> {
  const { configured } = getSupabaseClients();
  if (configured) {
    return {
      mode: 'supabase',
      needsInitialSetup: false,
      ownerEmailHint: process.env.ADMIN_EMAIL || undefined,
      mfaEnabled: true,
    };
  }

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD_HASH) {
    return {
      mode: 'local_preview',
      needsInitialSetup: false,
      ownerEmailHint: process.env.ADMIN_EMAIL,
      mfaEnabled: Boolean(process.env.ADMIN_TOTP_SECRET),
    };
  }

  const db = getLocalDb();
  const existing = db
    .prepare('SELECT email, totp_enabled FROM owner_admin WHERE id = 1')
    .get() as { email: string; totp_enabled: number } | undefined;

  if (!existing) {
    return {
      mode: 'local_preview',
      needsInitialSetup: true,
      mfaEnabled: false,
    };
  }

  return {
    mode: 'local_preview',
    needsInitialSetup: false,
    ownerEmailHint: existing.email,
    mfaEnabled: Boolean(existing.totp_enabled),
  };
}

export async function claimInitialOwnerAdmin(params: {
  email: string;
  password: string;
  enableMfa: boolean;
}): Promise<{ email: string; totpSecret?: string; totpUri?: string }> {
  const { configured } = getSupabaseClients();
  if (configured) {
    throw new Error(
      'Supabase Auth is active. Create the owner account directly in Supabase Authentication and insert its UID into public.admin_users.'
    );
  }
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD_HASH) {
    throw new Error('Owner administrator is already configured via environment secrets.');
  }

  const db = getLocalDb();
  const existing = db.prepare('SELECT id FROM owner_admin WHERE id = 1').get();
  if (existing) {
    throw new Error('Owner administrator account has already been claimed.');
  }

  const passwordHash = hashPassword(params.password);
  const totpSecret = params.enableMfa ? generateTotpSecret() : null;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO owner_admin (id, email, password_hash, totp_secret, totp_enabled, created_at)
     VALUES (1, ?, ?, ?, ?, ?)`
  ).run(params.email, passwordHash, totpSecret, params.enableMfa ? 1 : 0, now);

  await logAdminAction({
    adminEmail: params.email,
    action: 'OWNER_ACCOUNT_CLAIMED',
    targetType: 'owner_admin',
    targetId: '1',
    details: { mfa_enabled: params.enableMfa },
    ipAddress: null,
  });

  return {
    email: params.email,
    totpSecret: totpSecret || undefined,
    totpUri: totpSecret ? buildTotpUri(params.email, totpSecret) : undefined,
  };
}

export async function authenticateOwnerAdmin(params: {
  email: string;
  password: string;
  totpCode?: string;
}): Promise<{
  ok: boolean;
  mode: 'supabase' | 'local_preview';
  email?: string;
  supabaseUserId?: string;
  mfaRequired?: boolean;
  mfaVerified: boolean;
  error?: string;
}> {
  const { configured, adminClient, authClient } = getSupabaseClients();

  if (configured && adminClient && authClient) {
    const { data: authData, error: authErr } = await authClient.auth.signInWithPassword({
      email: params.email,
      password: params.password,
    });
    if (authErr || !authData.user) {
      return {
        ok: false,
        mode: 'supabase',
        mfaVerified: false,
        error: 'Invalid owner email or password.',
      };
    }

    const { data: adminRow, error: adminErr } = await adminClient
      .from('admin_users')
      .select('id, email, role')
      .eq('id', authData.user.id)
      .eq('role', 'owner')
      .single();

    if (adminErr || !adminRow) {
      return {
        ok: false,
        mode: 'supabase',
        mfaVerified: false,
        error: 'Access denied. This account is not registered as the MR ENGINEER owner.',
      };
    }

    // Verify Supabase TOTP MFA factor if enrolled, or ADMIN_TOTP_SECRET env if set
    const userClient = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_ANON_KEY!,
      {
        global: { headers: { Authorization: `Bearer ${authData.session.access_token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      }
    );
    const { data: factors } = await userClient.auth.mfa.listFactors();
    const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
    if (verifiedTotp) {
      if (!params.totpCode) {
        return {
          ok: false,
          mode: 'supabase',
          mfaRequired: true,
          mfaVerified: false,
          error: 'Enter the 6-digit code from your authenticator app.',
        };
      }
      const ch = await userClient.auth.mfa.challenge({ factorId: verifiedTotp.id });
      if (ch.error || !ch.data) {
        return {
          ok: false,
          mode: 'supabase',
          mfaRequired: true,
          mfaVerified: false,
          error: 'Unable to initiate MFA challenge.',
        };
      }
      const ver = await userClient.auth.mfa.verify({
        factorId: verifiedTotp.id,
        challengeId: ch.data.id,
        code: params.totpCode,
      });
      if (ver.error) {
        return {
          ok: false,
          mode: 'supabase',
          mfaRequired: true,
          mfaVerified: false,
          error: 'Invalid 6-digit MFA code.',
        };
      }
      return {
        ok: true,
        mode: 'supabase',
        email: adminRow.email,
        supabaseUserId: authData.user.id,
        mfaVerified: true,
      };
    }

    if (process.env.ADMIN_TOTP_SECRET) {
      if (!params.totpCode) {
        return {
          ok: false,
          mode: 'supabase',
          mfaRequired: true,
          mfaVerified: false,
          error: 'Enter the 6-digit authenticator MFA code.',
        };
      }
      if (!verifyTotpCode(process.env.ADMIN_TOTP_SECRET, params.totpCode)) {
        return {
          ok: false,
          mode: 'supabase',
          mfaRequired: true,
          mfaVerified: false,
          error: 'Invalid 6-digit authenticator MFA code.',
        };
      }
      return {
        ok: true,
        mode: 'supabase',
        email: adminRow.email,
        supabaseUserId: authData.user.id,
        mfaVerified: true,
      };
    }

    return {
      ok: true,
      mode: 'supabase',
      email: adminRow.email,
      supabaseUserId: authData.user.id,
      mfaVerified: false,
    };
  }

  // Local Preview Auth (Env secrets override claimed DB credentials)
  let storedEmail = process.env.ADMIN_EMAIL || '';
  let storedHash = process.env.ADMIN_PASSWORD_HASH || '';
  let totpSecret = process.env.ADMIN_TOTP_SECRET || '';

  if (!storedEmail || !storedHash) {
    const db = getLocalDb();
    const row = db
      .prepare('SELECT email, password_hash, totp_secret, totp_enabled FROM owner_admin WHERE id = 1')
      .get() as
      | { email: string; password_hash: string; totp_secret: string | null; totp_enabled: number }
      | undefined;
    if (!row) {
      return {
        ok: false,
        mode: 'local_preview',
        mfaVerified: false,
        error: 'No owner account configured yet. Complete First-Run Owner Setup first.',
      };
    }
    storedEmail = row.email;
    storedHash = row.password_hash;
    totpSecret = row.totp_enabled && row.totp_secret ? row.totp_secret : '';
  }

  if (params.email.toLowerCase() !== storedEmail.toLowerCase()) {
    return {
      ok: false,
      mode: 'local_preview',
      mfaVerified: false,
      error: 'Invalid owner email or password.',
    };
  }

  if (!verifyPassword(params.password, storedHash)) {
    return {
      ok: false,
      mode: 'local_preview',
      mfaVerified: false,
      error: 'Invalid owner email or password.',
    };
  }

  if (totpSecret) {
    if (!params.totpCode) {
      return {
        ok: false,
        mode: 'local_preview',
        mfaRequired: true,
        mfaVerified: false,
        error: 'Enter the 6-digit code from your authenticator app.',
      };
    }
    if (!verifyTotpCode(totpSecret, params.totpCode)) {
      return {
        ok: false,
        mode: 'local_preview',
        mfaRequired: true,
        mfaVerified: false,
        error: 'Invalid 6-digit MFA code.',
      };
    }
    return {
      ok: true,
      mode: 'local_preview',
      email: storedEmail,
      mfaVerified: true,
    };
  }

  return {
    ok: true,
    mode: 'local_preview',
    email: storedEmail,
    mfaVerified: false,
  };
}

// -----------------------------------------------------------------------------
// Admin Management Operations (Protected on Express Routes)
// -----------------------------------------------------------------------------

export async function logAdminAction(params: {
  adminEmail: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    await adminClient.from('admin_audit_logs').insert({
      admin_email: params.adminEmail,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId || null,
      details: params.details || {},
      ip_address: params.ipAddress || null,
    });
    return;
  }

  const db = getLocalDb();
  db.prepare(
    `INSERT INTO admin_audit_logs (id, admin_email, action, target_type, target_id, details, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    params.adminEmail,
    params.action,
    params.targetType,
    params.targetId || null,
    JSON.stringify(params.details || {}),
    params.ipAddress || null,
    new Date().toISOString()
  );
}

export async function adminListBookings(searchCode?: string): Promise<BookingRecord[]> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    let query = adminClient
      .from('bookings')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (searchCode) {
      query = query.ilike('booking_code', `%${searchCode}%`);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []) as BookingRecord[];
  }

  const db = getLocalDb();
  if (searchCode) {
    return db
      .prepare(
        `SELECT * FROM bookings WHERE booking_code LIKE ? ORDER BY created_at DESC LIMIT 200`
      )
      .all(`%${searchCode}%`) as unknown as BookingRecord[];
  }
  return db
    .prepare('SELECT * FROM bookings ORDER BY created_at DESC LIMIT 200')
    .all() as unknown as BookingRecord[];
}

export async function adminUpdateBookingStatus(
  bookingId: string,
  status: BookingStatus
): Promise<BookingRecord> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { data, error } = await adminClient
      .from('bookings')
      .update({ status })
      .eq('id', bookingId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as BookingRecord;
  }

  const db = getLocalDb();
  const now = new Date().toISOString();
  const res = db
    .prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?')
    .run(status, now, bookingId);
  if (res.changes === 0) throw new Error('Booking not found.');
  return db
    .prepare('SELECT * FROM bookings WHERE id = ?')
    .get(bookingId) as unknown as BookingRecord;
}

export async function adminUpsertCategory(input: {
  id?: string;
  division: ServiceDivision;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
}): Promise<ServiceCategory> {
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const { configured, adminClient } = getSupabaseClients();

  if (configured && adminClient) {
    if (input.id) {
      const { data, error } = await adminClient
        .from('service_categories')
        .update({
          division: input.division,
          name: input.name,
          description: input.description,
          sort_order: input.sort_order,
          is_active: input.is_active,
        })
        .eq('id', input.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as ServiceCategory;
    }
    const { data, error } = await adminClient
      .from('service_categories')
      .insert({
        division: input.division,
        slug: `${slug}-${crypto.randomInt(100, 999)}`,
        name: input.name,
        description: input.description,
        sort_order: input.sort_order,
        is_active: input.is_active,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as ServiceCategory;
  }

  const db = getLocalDb();
  const now = new Date().toISOString();
  if (input.id) {
    db.prepare(
      `UPDATE service_categories
       SET division = ?, name = ?, description = ?, sort_order = ?, is_active = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      input.division,
      input.name,
      input.description,
      input.sort_order,
      input.is_active ? 1 : 0,
      now,
      input.id
    );
    const row = db
      .prepare('SELECT * FROM service_categories WHERE id = ?')
      .get(input.id) as Record<string, unknown>;
    return mapSqliteCategory(row);
  }

  const id = crypto.randomUUID();
  const uniqueSlug = `${slug}-${crypto.randomInt(100, 999)}`;
  db.prepare(
    `INSERT INTO service_categories (id, division, slug, name, description, sort_order, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.division,
    uniqueSlug,
    input.name,
    input.description,
    input.sort_order,
    input.is_active ? 1 : 0,
    now,
    now
  );
  const row = db
    .prepare('SELECT * FROM service_categories WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapSqliteCategory(row);
}

export async function adminUpsertService(input: {
  id?: string;
  category_id: string;
  name: string;
  short_description: string;
  includes: string[];
  warranty_duration: string;
  warranty_coverage: string;
  warranty_conditions: string;
  image_key?: string | null;
  sort_order: number;
  is_active: boolean;
}): Promise<ServiceItem> {
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const { configured, adminClient } = getSupabaseClients();

  if (configured && adminClient) {
    if (input.id) {
      const { data, error } = await adminClient
        .from('services')
        .update({
          category_id: input.category_id,
          name: input.name,
          short_description: input.short_description,
          includes: input.includes,
          warranty_duration: input.warranty_duration,
          warranty_coverage: input.warranty_coverage,
          warranty_conditions: input.warranty_conditions,
          image_key: input.image_key || null,
          sort_order: input.sort_order,
          is_active: input.is_active,
        })
        .eq('id', input.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as ServiceItem;
    }
    const { data, error } = await adminClient
      .from('services')
      .insert({
        category_id: input.category_id,
        slug: `${slug}-${crypto.randomInt(100, 999)}`,
        name: input.name,
        short_description: input.short_description,
        includes: input.includes,
        warranty_duration: input.warranty_duration,
        warranty_coverage: input.warranty_coverage,
        warranty_conditions: input.warranty_conditions,
        image_key: input.image_key || null,
        sort_order: input.sort_order,
        is_active: input.is_active,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as ServiceItem;
  }

  const db = getLocalDb();
  const now = new Date().toISOString();
  if (input.id) {
    db.prepare(
      `UPDATE services
       SET category_id = ?, name = ?, short_description = ?, includes = ?,
           warranty_duration = ?, warranty_coverage = ?, warranty_conditions = ?,
           image_key = ?, sort_order = ?, is_active = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      input.category_id,
      input.name,
      input.short_description,
      JSON.stringify(input.includes),
      input.warranty_duration,
      input.warranty_coverage,
      input.warranty_conditions,
      input.image_key || null,
      input.sort_order,
      input.is_active ? 1 : 0,
      now,
      input.id
    );
    const row = db
      .prepare('SELECT * FROM services WHERE id = ?')
      .get(input.id) as Record<string, unknown>;
    return mapSqliteService(row);
  }

  const id = crypto.randomUUID();
  const uniqueSlug = `${slug}-${crypto.randomInt(100, 999)}`;
  db.prepare(
    `INSERT INTO services (
      id, category_id, slug, name, short_description, includes,
      warranty_duration, warranty_coverage, warranty_conditions,
      image_key, sort_order, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.category_id,
    uniqueSlug,
    input.name,
    input.short_description,
    JSON.stringify(input.includes),
    input.warranty_duration,
    input.warranty_coverage,
    input.warranty_conditions,
    input.image_key || null,
    input.sort_order,
    input.is_active ? 1 : 0,
    now,
    now
  );
  const row = db
    .prepare('SELECT * FROM services WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapSqliteService(row);
}

export async function adminUpdateWarrantySettings(input: {
  headline: string;
  summary: string;
  general_terms: string;
  claim_process: string;
}): Promise<WarrantySettings> {
  const { configured, adminClient } = getSupabaseClients();
  const now = new Date().toISOString();
  if (configured && adminClient) {
    const { data, error } = await adminClient
      .from('warranty_settings')
      .update({
        headline: input.headline,
        summary: input.summary,
        general_terms: input.general_terms,
        claim_process: input.claim_process,
        updated_at: now,
      })
      .eq('id', 1)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as WarrantySettings;
  }

  const db = getLocalDb();
  db.prepare(
    `UPDATE warranty_settings
     SET headline = ?, summary = ?, general_terms = ?, claim_process = ?, updated_at = ?
     WHERE id = 1`
  ).run(input.headline, input.summary, input.general_terms, input.claim_process, now);
  return db
    .prepare('SELECT * FROM warranty_settings WHERE id = 1')
    .get() as unknown as WarrantySettings;
}

export async function adminListSlotsAndBlocks(): Promise<{
  slots: AppointmentSlot[];
  blockedDates: BlockedSlotDate[];
}> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const [sRes, bRes] = await Promise.all([
      adminClient.from('appointment_slots').select('*').order('sort_order', { ascending: true }),
      adminClient.from('blocked_slot_dates').select('*').order('blocked_date', { ascending: true }),
    ]);
    if (sRes.error) throw new Error(sRes.error.message);
    if (bRes.error) throw new Error(bRes.error.message);
    return {
      slots: (sRes.data || []) as AppointmentSlot[],
      blockedDates: (bRes.data || []) as BlockedSlotDate[],
    };
  }

  const db = getLocalDb();
  const slotRows = db
    .prepare('SELECT * FROM appointment_slots ORDER BY sort_order ASC, start_hour ASC')
    .all() as Record<string, unknown>[];
  const blockRows = db
    .prepare('SELECT * FROM blocked_slot_dates ORDER BY blocked_date ASC')
    .all() as unknown as BlockedSlotDate[];

  return {
    slots: slotRows.map((r) => ({
      id: String(r.id),
      slot_label: String(r.slot_label),
      start_hour: Number(r.start_hour),
      end_hour: Number(r.end_hour),
      max_bookings_per_day: Number(r.max_bookings_per_day),
      is_active: Boolean(r.is_active),
      sort_order: Number(r.sort_order),
    })),
    blockedDates: blockRows,
  };
}

export async function adminUpdateSlot(
  slotId: string,
  updates: { max_bookings_per_day: number; is_active: boolean }
): Promise<void> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { error } = await adminClient
      .from('appointment_slots')
      .update(updates)
      .eq('id', slotId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = getLocalDb();
  db.prepare(
    'UPDATE appointment_slots SET max_bookings_per_day = ?, is_active = ? WHERE id = ?'
  ).run(updates.max_bookings_per_day, updates.is_active ? 1 : 0, slotId);
}

export async function adminAddBlockedDate(input: {
  blocked_date: string;
  slot_id: string | null;
  reason: string | null;
}): Promise<BlockedSlotDate> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { data, error } = await adminClient
      .from('blocked_slot_dates')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as BlockedSlotDate;
  }

  const db = getLocalDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO blocked_slot_dates (id, blocked_date, slot_id, reason, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, input.blocked_date, input.slot_id, input.reason, now);
  return db
    .prepare('SELECT * FROM blocked_slot_dates WHERE id = ?')
    .get(id) as unknown as BlockedSlotDate;
}

export async function adminRemoveBlockedDate(blockId: string): Promise<void> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { error } = await adminClient
      .from('blocked_slot_dates')
      .delete()
      .eq('id', blockId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = getLocalDb();
  db.prepare('DELETE FROM blocked_slot_dates WHERE id = ?').run(blockId);
}

export async function adminListReviews(adminToken: string): Promise<CustomerReview[]> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { data, error } = await adminClient
      .from('customer_reviews')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    const rows = (data || []) as CustomerReview[];
    return Promise.all(
      rows.map(async (r) => {
        if (!r.photo_path) return { ...r, photo_url: null };
        const signed = await adminClient.storage
          .from('review-photos')
          .createSignedUrl(r.photo_path, 600);
        return { ...r, photo_url: signed.data?.signedUrl || null };
      })
    );
  }

  const db = getLocalDb();
  const rows = db
    .prepare('SELECT * FROM customer_reviews ORDER BY created_at DESC')
    .all() as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.id),
    display_name: String(r.display_name),
    locality: String(r.locality),
    division: (r.division as ServiceDivision) || null,
    service_name: r.service_name ? String(r.service_name) : null,
    rating: Number(r.rating),
    feedback: String(r.feedback),
    photo_path: r.photo_path ? String(r.photo_path) : null,
    photo_url: r.photo_path
      ? `/api/admin/reviews/${String(r.id)}/photo?token=${encodeURIComponent(adminToken)}`
      : null,
    consent_given: Boolean(r.consent_given),
    is_approved: Boolean(r.is_approved),
    created_at: String(r.created_at),
    approved_at: r.approved_at ? String(r.approved_at) : null,
  }));
}

export async function adminUpdateReview(
  reviewId: string,
  action: 'approve' | 'hide' | 'remove_photo' | 'delete'
): Promise<void> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { data: rev } = await adminClient
      .from('customer_reviews')
      .select('photo_path')
      .eq('id', reviewId)
      .single();

    if (action === 'approve') {
      const { error } = await adminClient
        .from('customer_reviews')
        .update({ is_approved: true, approved_at: new Date().toISOString() })
        .eq('id', reviewId);
      if (error) throw new Error(error.message);
    } else if (action === 'hide') {
      const { error } = await adminClient
        .from('customer_reviews')
        .update({ is_approved: false, approved_at: null })
        .eq('id', reviewId);
      if (error) throw new Error(error.message);
    } else if (action === 'remove_photo') {
      if (rev?.photo_path) {
        await adminClient.storage.from('review-photos').remove([rev.photo_path]);
      }
      const { error } = await adminClient
        .from('customer_reviews')
        .update({ photo_path: null })
        .eq('id', reviewId);
      if (error) throw new Error(error.message);
    } else if (action === 'delete') {
      if (rev?.photo_path) {
        await adminClient.storage.from('review-photos').remove([rev.photo_path]);
      }
      const { error } = await adminClient
        .from('customer_reviews')
        .delete()
        .eq('id', reviewId);
      if (error) throw new Error(error.message);
    }
    return;
  }

  const db = getLocalDb();
  const rev = db
    .prepare('SELECT photo_path FROM customer_reviews WHERE id = ?')
    .get(reviewId) as { photo_path?: string } | undefined;

  if (action === 'approve') {
    db.prepare('UPDATE customer_reviews SET is_approved = 1, approved_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      reviewId
    );
  } else if (action === 'hide') {
    db.prepare('UPDATE customer_reviews SET is_approved = 0, approved_at = NULL WHERE id = ?').run(
      reviewId
    );
  } else if (action === 'remove_photo') {
    if (rev?.photo_path) {
      const target = resolvePrivatePhotoPath(rev.photo_path);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    db.prepare('UPDATE customer_reviews SET photo_path = NULL WHERE id = ?').run(reviewId);
  } else if (action === 'delete') {
    if (rev?.photo_path) {
      const target = resolvePrivatePhotoPath(rev.photo_path);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    db.prepare('DELETE FROM customer_reviews WHERE id = ?').run(reviewId);
  }
}

export async function adminListAuditLogs(): Promise<AdminAuditLog[]> {
  const { configured, adminClient } = getSupabaseClients();
  if (configured && adminClient) {
    const { data, error } = await adminClient
      .from('admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return (data || []) as AdminAuditLog[];
  }

  const db = getLocalDb();
  const rows = db
    .prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 100')
    .all() as Record<string, unknown>[];

  return rows.map((r) => {
    let details: Record<string, unknown> = {};
    try {
      details = JSON.parse(String(r.details || '{}'));
    } catch {
      details = {};
    }
    return {
      id: String(r.id),
      admin_email: String(r.admin_email),
      action: String(r.action),
      target_type: String(r.target_type),
      target_id: r.target_id ? String(r.target_id) : null,
      details,
      ip_address: r.ip_address ? String(r.ip_address) : null,
      created_at: String(r.created_at),
    };
  });
}

export async function adminToggleLocalMfa(
  email: string,
  enable: boolean
): Promise<{ totpEnabled: boolean; totpSecret?: string; totpUri?: string }> {
  const { configured } = getSupabaseClients();
  if (configured) {
    throw new Error(
      'In Supabase mode, manage TOTP MFA directly via Supabase Authentication factors.'
    );
  }
  const db = getLocalDb();
  if (enable) {
    const secret = generateTotpSecret();
    db.prepare('UPDATE owner_admin SET totp_secret = ?, totp_enabled = 1 WHERE email = ?').run(
      secret,
      email
    );
    return {
      totpEnabled: true,
      totpSecret: secret,
      totpUri: buildTotpUri(email, secret),
    };
  }
  db.prepare('UPDATE owner_admin SET totp_secret = NULL, totp_enabled = 0 WHERE email = ?').run(
    email
  );
  return { totpEnabled: false };
}
