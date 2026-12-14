export type ServiceDivision = 'mobile_care' | 'home_care';

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface ServiceCategory {
  id: string;
  division: ServiceDivision;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
}

export interface ServiceItem {
  id: string;
  category_id: string;
  slug: string;
  name: string;
  short_description: string;
  includes: string[];
  warranty_duration: string;
  warranty_coverage: string;
  warranty_conditions: string;
  image_key: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface WarrantySettings {
  id: number;
  headline: string;
  summary: string;
  general_terms: string;
  claim_process: string;
  updated_at: string;
}

export interface AppointmentSlot {
  id: string;
  slot_label: string;
  start_hour: number;
  end_hour: number;
  max_bookings_per_day: number;
  is_active: boolean;
  sort_order: number;
}

export interface SlotAvailability {
  slot_id: string;
  slot_label: string;
  start_hour: number;
  end_hour: number;
  max_bookings_per_day: number;
  booked_count: number;
  remaining_count: number;
  is_blocked: boolean;
}

export interface BlockedSlotDate {
  id: string;
  blocked_date: string;
  slot_id: string | null;
  reason: string | null;
  created_at: string;
}

export interface BookingRecord {
  id: string;
  booking_code: string;
  customer_name: string;
  phone: string;
  address: string;
  division: ServiceDivision;
  category_id: string;
  service_id: string;
  category_name: string;
  service_name: string;
  warranty_snapshot: string;
  appointment_date: string;
  slot_id: string;
  appointment_slot: string;
  payment_method: 'COD';
  status: BookingStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerReview {
  id: string;
  display_name: string;
  locality: string;
  division: ServiceDivision | null;
  service_name: string | null;
  rating: number;
  feedback: string;
  photo_path: string | null;
  photo_url?: string | null;
  consent_given: boolean;
  is_approved: boolean;
  created_at: string;
  approved_at: string | null;
}

export interface AdminAuditLog {
  id: string;
  admin_email: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface SystemHealth {
  ok: boolean;
  storageMode: 'supabase' | 'local_preview';
  supabaseConfigured: boolean;
  databaseConnected: boolean;
  turnstileEnabled: boolean;
  message: string;
}
