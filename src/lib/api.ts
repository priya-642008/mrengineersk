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
} from '../types/domain';

export interface CatalogResponse {
  categories: ServiceCategory[];
  services: ServiceItem[];
  warrantySettings: WarrantySettings;
}

export interface ChallengeResponse {
  question: string;
  token: string;
}

export interface BookingConfirmation {
  booking_code: string;
  category_name: string;
  service_name: string;
  appointment_date: string;
  appointment_slot: string;
  warranty_snapshot: string;
  payment_method: 'COD';
  status: BookingStatus;
}

export interface AdminBootstrapStatus {
  mode: 'supabase' | 'local_preview';
  needsInitialSetup: boolean;
  ownerEmailHint?: string;
  mfaEnabled: boolean;
}

export interface AdminSessionInfo {
  email: string;
  role: 'owner';
  mode: 'supabase' | 'local_preview';
  mfaVerified: boolean;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchSystemHealth(): Promise<SystemHealth> {
  const res = await fetch('/api/health');
  return parseJson<SystemHealth>(res);
}

export async function fetchChallenge(): Promise<ChallengeResponse> {
  const res = await fetch('/api/challenge', { cache: 'no-store' });
  return parseJson<ChallengeResponse>(res);
}

export async function fetchPublicCatalog(): Promise<CatalogResponse> {
  const res = await fetch('/api/catalog');
  return parseJson<CatalogResponse>(res);
}

export async function fetchSlotAvailability(
  date: string
): Promise<{ date: string; slots: SlotAvailability[] }> {
  const res = await fetch(`/api/slots?date=${encodeURIComponent(date)}`);
  return parseJson<{ date: string; slots: SlotAvailability[] }>(res);
}

export async function submitBooking(payload: {
  customer_name: string;
  phone: string;
  address: string;
  category_id: string;
  service_id: string;
  appointment_date: string;
  slot_id: string;
  notes?: string;
  challenge_token: string;
  challenge_answer: string;
  website?: string;
  turnstile_token?: string;
}): Promise<{ message: string; booking: BookingConfirmation }> {
  const res = await fetch('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<{ message: string; booking: BookingConfirmation }>(res);
}

export async function fetchApprovedReviews(): Promise<{ reviews: CustomerReview[] }> {
  const res = await fetch('/api/reviews');
  return parseJson<{ reviews: CustomerReview[] }>(res);
}

export async function submitCustomerReview(formData: FormData): Promise<{ message: string }> {
  const res = await fetch('/api/reviews', {
    method: 'POST',
    body: formData,
  });
  return parseJson<{ message: string }>(res);
}

// -----------------------------------------------------------------------------
// Owner-Only Admin API Calls (Bearer Token Kept Strictly in Memory)
// -----------------------------------------------------------------------------

function authHeaders(token: string, isJson = true): HeadersInit {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (isJson) headers['Content-Type'] = 'application/json';
  return headers;
}

export async function fetchAdminBootstrapStatus(): Promise<AdminBootstrapStatus> {
  const res = await fetch('/api/admin/bootstrap-status', { cache: 'no-store' });
  return parseJson<AdminBootstrapStatus>(res);
}

export async function claimOwnerAccount(payload: {
  email: string;
  password: string;
  enable_mfa: boolean;
}): Promise<{ message: string; email: string; totpSecret?: string; totpUri?: string }> {
  const res = await fetch('/api/admin/bootstrap-claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<{ message: string; email: string; totpSecret?: string; totpUri?: string }>(res);
}

export async function loginOwnerAdmin(payload: {
  email: string;
  password: string;
  totp_code?: string;
}): Promise<{ token: string; admin: AdminSessionInfo }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    admin?: AdminSessionInfo;
    error?: string;
    mfaRequired?: boolean;
  };
  if (!res.ok) {
    const err = new Error(data.error || 'Authentication failed.') as Error & {
      mfaRequired?: boolean;
    };
    err.mfaRequired = data.mfaRequired;
    throw err;
  }
  return { token: data.token!, admin: data.admin! };
}

export async function fetchAdminBookings(
  token: string,
  search?: string
): Promise<{ bookings: BookingRecord[] }> {
  const url = search
    ? `/api/admin/bookings?search=${encodeURIComponent(search)}`
    : '/api/admin/bookings';
  const res = await fetch(url, { headers: authHeaders(token, false) });
  return parseJson<{ bookings: BookingRecord[] }>(res);
}

export async function updateAdminBookingStatus(
  token: string,
  bookingId: string,
  status: BookingStatus
): Promise<{ booking: BookingRecord }> {
  const res = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/status`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ status }),
  });
  return parseJson<{ booking: BookingRecord }>(res);
}

export async function fetchAdminCatalog(token: string): Promise<CatalogResponse> {
  const res = await fetch('/api/admin/catalog', { headers: authHeaders(token, false) });
  return parseJson<CatalogResponse>(res);
}

export async function saveAdminCategory(
  token: string,
  payload: {
    id?: string;
    division: ServiceDivision;
    name: string;
    description: string;
    sort_order: number;
    is_active: boolean;
  }
): Promise<{ category: ServiceCategory }> {
  const url = payload.id
    ? `/api/admin/categories/${encodeURIComponent(payload.id)}`
    : '/api/admin/categories';
  const res = await fetch(url, {
    method: payload.id ? 'PUT' : 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJson<{ category: ServiceCategory }>(res);
}

export async function saveAdminService(
  token: string,
  payload: {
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
  }
): Promise<{ service: ServiceItem }> {
  const url = payload.id
    ? `/api/admin/services/${encodeURIComponent(payload.id)}`
    : '/api/admin/services';
  const res = await fetch(url, {
    method: payload.id ? 'PUT' : 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJson<{ service: ServiceItem }>(res);
}

export async function saveAdminWarrantySettings(
  token: string,
  payload: {
    headline: string;
    summary: string;
    general_terms: string;
    claim_process: string;
  }
): Promise<{ warrantySettings: WarrantySettings }> {
  const res = await fetch('/api/admin/warranty', {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJson<{ warrantySettings: WarrantySettings }>(res);
}

export async function fetchAdminSlots(
  token: string
): Promise<{ slots: AppointmentSlot[]; blockedDates: BlockedSlotDate[] }> {
  const res = await fetch('/api/admin/slots', { headers: authHeaders(token, false) });
  return parseJson<{ slots: AppointmentSlot[]; blockedDates: BlockedSlotDate[] }>(res);
}

export async function updateAdminSlot(
  token: string,
  slotId: string,
  payload: { max_bookings_per_day: number; is_active: boolean }
): Promise<void> {
  const res = await fetch(`/api/admin/slots/${encodeURIComponent(slotId)}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function addAdminBlockedDate(
  token: string,
  payload: { blocked_date: string; slot_id: string | null; reason: string | null }
): Promise<{ blockedDate: BlockedSlotDate }> {
  const res = await fetch('/api/admin/blocked-dates', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJson<{ blockedDate: BlockedSlotDate }>(res);
}

export async function removeAdminBlockedDate(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/blocked-dates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(token, false),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function fetchAdminReviews(
  token: string
): Promise<{ reviews: CustomerReview[] }> {
  const res = await fetch('/api/admin/reviews', { headers: authHeaders(token, false) });
  return parseJson<{ reviews: CustomerReview[] }>(res);
}

export async function moderateAdminReview(
  token: string,
  reviewId: string,
  action: 'approve' | 'hide' | 'remove_photo' | 'delete'
): Promise<void> {
  const res = await fetch(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ action }),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function fetchAdminAuditLogs(
  token: string
): Promise<{ logs: AdminAuditLog[] }> {
  const res = await fetch('/api/admin/audit-logs', { headers: authHeaders(token, false) });
  return parseJson<{ logs: AdminAuditLog[] }>(res);
}

export async function toggleAdminMfa(
  token: string,
  enable: boolean
): Promise<{ totpEnabled: boolean; totpSecret?: string; totpUri?: string }> {
  const res = await fetch('/api/admin/mfa/toggle', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ enable }),
  });
  return parseJson<{ totpEnabled: boolean; totpSecret?: string; totpUri?: string }>(res);
}

export async function fetchAdminMigrations(
  token: string
): Promise<{ migrations: Array<{ filename: string; sql: string }> }> {
  const res = await fetch('/api/admin/migrations', { headers: authHeaders(token, false) });
  return parseJson<{ migrations: Array<{ filename: string; sql: string }> }>(res);
}
