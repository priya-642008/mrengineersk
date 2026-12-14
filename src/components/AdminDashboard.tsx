import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  Check,
  ClipboardList,
  Copy,
  Database,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  addAdminBlockedDate,
  claimOwnerAccount,
  fetchAdminAuditLogs,
  fetchAdminBookings,
  fetchAdminBootstrapStatus,
  fetchAdminCatalog,
  fetchAdminMigrations,
  fetchAdminReviews,
  fetchAdminSlots,
  fetchSystemHealth,
  loginOwnerAdmin,
  moderateAdminReview,
  removeAdminBlockedDate,
  saveAdminCategory,
  saveAdminService,
  saveAdminWarrantySettings,
  toggleAdminMfa,
  updateAdminBookingStatus,
  updateAdminSlot,
  type AdminBootstrapStatus,
  type AdminSessionInfo,
} from '../lib/api';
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
  SystemHealth,
  WarrantySettings,
} from '../types/domain';

type AdminTab =
  | 'bookings'
  | 'catalog'
  | 'slots'
  | 'warranty'
  | 'reviews'
  | 'audit'
  | 'supabase';

interface AdminDashboardProps {
  onCatalogChanged: () => void;
  onExitAdmin: () => void;
}

const BOOKING_STATUS_OPTIONS: BookingStatus[] = [
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
];

function statusStyle(status: BookingStatus): string {
  switch (status) {
    case 'completed':
      return 'text-emerald-800 bg-emerald-50 border-emerald-200';
    case 'confirmed':
    case 'in_progress':
      return 'text-blue-900 bg-blue-50 border-blue-200';
    case 'cancelled':
      return 'text-red-800 bg-red-50 border-red-200';
    default:
      return 'text-amber-900 bg-amber-50 border-amber-200';
  }
}

export function AdminDashboard({
  onCatalogChanged,
  onExitAdmin,
}: AdminDashboardProps) {
  const [bootstrap, setBootstrap] = useState<AdminBootstrapStatus | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [adminInfo, setAdminInfo] = useState<AdminSessionInfo | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('bookings');

  // Auth / First-run setup form states
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupEnableMfa, setSetupEnableMfa] = useState(true);
  const [claimedTotpInfo, setClaimedTotpInfo] = useState<{
    secret?: string;
    uri?: string;
  } | null>(null);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginTotp, setLoginTotp] = useState('');
  const [mfaPrompted, setMfaPrompted] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Dashboard data states
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [bookingSearch, setBookingSearch] = useState('');
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [warranty, setWarranty] = useState<WarrantySettings | null>(null);
  const [slots, setSlots] = useState<AppointmentSlot[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedSlotDate[]>([]);
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [migrations, setMigrations] = useState<Array<{ filename: string; sql: string }>>([]);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [panelNotice, setPanelNotice] = useState('');
  const [panelError, setPanelError] = useState('');

  // Category editor state
  const [catForm, setCatForm] = useState<{
    id?: string;
    division: ServiceDivision;
    name: string;
    description: string;
    sort_order: number;
    is_active: boolean;
  }>({
    division: 'mobile_care',
    name: '',
    description: '',
    sort_order: 1,
    is_active: true,
  });

  // Service editor state
  const [svcForm, setSvcForm] = useState<{
    id?: string;
    category_id: string;
    name: string;
    short_description: string;
    includesText: string;
    warranty_duration: string;
    warranty_coverage: string;
    warranty_conditions: string;
    image_key: string;
    sort_order: number;
    is_active: boolean;
  }>({
    category_id: '',
    name: '',
    short_description: '',
    includesText: '',
    warranty_duration: '',
    warranty_coverage: '',
    warranty_conditions: '',
    image_key: 'mobile_display',
    sort_order: 1,
    is_active: true,
  });

  // Block date form state
  const [blockDateInput, setBlockDateInput] = useState('');
  const [blockSlotId, setBlockSlotId] = useState('');
  const [blockReason, setBlockReason] = useState('');

  // Global warranty editor state
  const [warrantyDraft, setWarrantyDraft] = useState({
    headline: '',
    summary: '',
    general_terms: '',
    claim_process: '',
  });

  // MFA enrollment banner inside Supabase/Security tab
  const [mfaSetupSecret, setMfaSetupSecret] = useState<{
    totpSecret?: string;
    totpUri?: string;
  } | null>(null);

  const loadBootstrapAndHealth = useCallback(async () => {
    try {
      const [bs, h] = await Promise.all([
        fetchAdminBootstrapStatus(),
        fetchSystemHealth(),
      ]);
      setBootstrap(bs);
      setHealth(h);
      if (bs.ownerEmailHint) {
        setLoginEmail(bs.ownerEmailHint);
      }
      if (bs.mfaEnabled) {
        setMfaPrompted(true);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadBootstrapAndHealth();
  }, [loadBootstrapAndHealth]);

  const loadAllAdminData = useCallback(
    async (authToken: string, searchQuery?: string) => {
      try {
        const [bRes, cRes, sRes, rRes, aRes, mRes] = await Promise.all([
          fetchAdminBookings(authToken, searchQuery),
          fetchAdminCatalog(authToken),
          fetchAdminSlots(authToken),
          fetchAdminReviews(authToken),
          fetchAdminAuditLogs(authToken),
          fetchAdminMigrations(authToken),
        ]);
        setBookings(bRes.bookings);
        setCategories(cRes.categories);
        setServices(cRes.services);
        setWarranty(cRes.warrantySettings);
        setWarrantyDraft({
          headline: cRes.warrantySettings.headline,
          summary: cRes.warrantySettings.summary,
          general_terms: cRes.warrantySettings.general_terms,
          claim_process: cRes.warrantySettings.claim_process,
        });
        if (!svcForm.category_id && cRes.categories.length > 0) {
          setSvcForm((prev) => ({ ...prev, category_id: cRes.categories[0].id }));
        }
        setSlots(sRes.slots);
        setBlockedDates(sRes.blockedDates);
        setReviews(rRes.reviews);
        setAuditLogs(aRes.logs);
        setMigrations(mRes.migrations);
      } catch (err) {
        setPanelError(err instanceof Error ? err.message : 'Unable to load admin data.');
      }
    },
    [svcForm.category_id]
  );

  const handleClaimOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await claimOwnerAccount({
        email: setupEmail,
        password: setupPassword,
        enable_mfa: setupEnableMfa,
      });
      setClaimedTotpInfo({ secret: res.totpSecret, uri: res.totpUri });
      setLoginEmail(res.email);
      setMfaPrompted(Boolean(res.totpSecret));
      await loadBootstrapAndHealth();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Owner setup failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await loginOwnerAdmin({
        email: loginEmail,
        password: loginPassword,
        totp_code: loginTotp || undefined,
      });
      setToken(res.token);
      setAdminInfo(res.admin);
      setLoginPassword('');
      setLoginTotp('');
      await loadAllAdminData(res.token);
    } catch (err) {
      const typed = err as Error & { mfaRequired?: boolean };
      if (typed.mfaRequired) setMfaPrompted(true);
      setAuthError(typed.message || 'Sign-in failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setAdminInfo(null);
    setBookings([]);
    setReviews([]);
    setAuditLogs([]);
  };

  const showSuccess = (msg: string) => {
    setPanelError('');
    setPanelNotice(msg);
    setTimeout(() => setPanelNotice(''), 4000);
  };

  if (!token || !adminInfo) {
    return (
      <section className="min-h-[80vh] bg-slate-50 py-12 px-4 sm:px-6">
        <div className="max-w-lg mx-auto bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-orange-600 mb-1.5">
                <Lock className="w-4 h-4" />
                <span>Owner-Only Protected Console</span>
              </div>
              <h1 className="font-display text-2xl font-extrabold text-[#0B1F3A]">
                {bootstrap?.needsInitialSetup
                  ? 'First-Run Owner Account Setup'
                  : 'MR ENGINEER Owner Sign-In'}
              </h1>
            </div>
            <button
              type="button"
              onClick={onExitAdmin}
              className="text-xs font-medium text-slate-600 hover:text-[#0B1F3A] underline cursor-pointer shrink-0"
            >
              Back to Site
            </button>
          </div>

          {health && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              <strong className="text-[#0B1F3A] block mb-0.5">
                Storage Status:{' '}
                {health.databaseConnected
                  ? 'Connected to Supabase PostgreSQL'
                  : 'Local Preview Storage (Supabase Not Connected Yet)'}
              </strong>
              <span>{health.message}</span>
            </div>
          )}

          {claimedTotpInfo && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 space-y-2">
              <p className="font-bold">Owner Account Claimed &amp; Locked</p>
              {claimedTotpInfo.secret ? (
                <>
                  <p>
                    Add this TOTP secret to Google Authenticator, Authy, or 1Password before
                    signing in:
                  </p>
                  <p className="font-mono font-bold bg-white px-3 py-2 rounded border border-emerald-200 select-all">
                    {claimedTotpInfo.secret}
                  </p>
                </>
              ) : (
                <p>You can now sign in with your owner email and password below.</p>
              )}
            </div>
          )}

          {bootstrap?.needsInitialSetup ? (
            <form onSubmit={handleClaimOwner} className="space-y-4">
              <p className="text-sm text-slate-600">
                Public admin registration is disabled. Claim the single owner administrator
                account using a strong password (minimum 12 characters with upper, lower,
                number, and symbol).
              </p>

              <div>
                <label
                  htmlFor="setup-email"
                  className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                >
                  Owner Email Address
                </label>
                <input
                  id="setup-email"
                  type="email"
                  required
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="owner@mrengineer.in"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-password"
                  className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                >
                  Strong Owner Password
                </label>
                <input
                  id="setup-password"
                  type="password"
                  required
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Min 12 chars (Upper, lower, digit, symbol)"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={setupEnableMfa}
                  onChange={(e) => setSetupEnableMfa(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-orange-600"
                />
                <span>
                  Enable TOTP 2-Factor Authentication (Authenticator App) for owner sign-in
                </span>
              </label>

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {authSubmitting ? 'Securing Owner Account...' : 'Create Single Owner Account'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                >
                  Owner Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                >
                  Owner Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              {mfaPrompted && (
                <div>
                  <label
                    htmlFor="login-totp"
                    className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                  >
                    6-Digit Authenticator MFA Code
                  </label>
                  <input
                    id="login-totp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={loginTotp}
                    onChange={(e) => setLoginTotp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono tabular-nums focus:border-[#0B1F3A] focus:outline-none"
                  />
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-[#143058] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {authSubmitting ? 'Verifying Credentials...' : 'Sign In to Owner Console'}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-[85vh] bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Top Context Bar */}
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">
              Owner Workspace / {adminInfo.email} ·{' '}
              {adminInfo.mfaVerified ? 'MFA Verified' : 'Password Session'}
            </p>
            <h1 className="font-display text-xl font-extrabold text-[#0B1F3A]">
              MR ENGINEER Operations &amp; Security Console
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadAllAdminData(token, bookingSearch)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#143058] rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {panelNotice && (
          <div
            role="status"
            className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            {panelNotice}
          </div>
        )}
        {panelError && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {panelError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Sidebar */}
          <aside className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-3 space-y-1">
            {(
              [
                ['bookings', 'Customer Bookings', ClipboardList],
                ['catalog', 'Services & Categories', Wrench],
                ['slots', 'Appointment Slots', CalendarClock],
                ['warranty', 'Warranty Terms', ShieldCheck],
                ['reviews', 'Reviews & Photos', MessageSquare],
                ['audit', 'Audit Logs', FileText],
                ['supabase', 'Supabase & Security', Database],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors text-left cursor-pointer ${
                  activeTab === key
                    ? 'bg-[#0B1F3A] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </aside>

          {/* Main Workspace */}
          <div className="lg:col-span-9 space-y-6">
            {/* 1. Bookings Tab */}
            {activeTab === 'bookings' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                      Customer Bookings ({bookings.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Private customer contacts and Tiruppur addresses visible only to the owner.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadAllAdminData(token, bookingSearch);
                    }}
                    className="flex items-center gap-2"
                  >
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={bookingSearch}
                        onChange={(e) => setBookingSearch(e.target.value)}
                        placeholder="Search Booking ID (MRE-...)"
                        className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 font-mono focus:border-[#0B1F3A] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                    >
                      Search
                    </button>
                  </form>
                </div>

                {bookings.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center">
                    <p className="text-sm font-semibold text-[#0B1F3A]">
                      No bookings found
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      Submitted doorstep appointments from customers will appear here immediately.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {bookings.map((b) => (
                      <div
                        key={b.id}
                        className="rounded-xl border border-slate-200 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="font-mono text-sm font-bold text-[#0B1F3A] tabular-nums">
                              {b.booking_code}
                            </span>
                            <span className="text-xs text-slate-500 ml-2 tabular-nums">
                              · Created {new Date(b.created_at).toLocaleString()}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold px-2.5 py-1 rounded border ${statusStyle(
                                b.status
                              )}`}
                            >
                              {b.status.replace('_', ' ')}
                            </span>
                            <select
                              aria-label={`Update status for ${b.booking_code}`}
                              value={b.status}
                              onChange={async (e) => {
                                const nextStatus = e.target.value as BookingStatus;
                                try {
                                  await updateAdminBookingStatus(token, b.id, nextStatus);
                                  showSuccess(`Updated ${b.booking_code} to ${nextStatus}.`);
                                  loadAllAdminData(token, bookingSearch);
                                } catch (err) {
                                  setPanelError(
                                    err instanceof Error ? err.message : 'Status update failed.'
                                  );
                                }
                              }}
                              className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                            >
                              {BOOKING_STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs border-t border-slate-100 pt-3">
                          <div>
                            <p className="text-slate-500">Customer &amp; Phone</p>
                            <p className="font-semibold text-[#0B1F3A] mt-0.5">
                              {b.customer_name}
                            </p>
                            <p className="font-mono text-slate-700 tabular-nums">{b.phone}</p>
                          </div>
                          <div>
                            <p className="text-slate-500">Service &amp; Slot</p>
                            <p className="font-semibold text-[#0B1F3A] mt-0.5">
                              {b.category_name} · {b.service_name}
                            </p>
                            <p className="font-mono text-slate-700 tabular-nums">
                              {b.appointment_date} | {b.appointment_slot} · COD
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Doorstep Address</p>
                            <p className="text-slate-700 mt-0.5">{b.address}</p>
                            {b.notes && (
                              <p className="text-slate-500 mt-0.5">Notes: {b.notes}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2. Categories & Services Tab */}
            {activeTab === 'catalog' && (
              <div className="space-y-6">
                {/* Category Manager */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    Manage Service Categories
                  </h2>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        await saveAdminCategory(token, catForm);
                        showSuccess(
                          catForm.id ? 'Category updated.' : 'New category added.'
                        );
                        setCatForm({
                          division: 'mobile_care',
                          name: '',
                          description: '',
                          sort_order: 1,
                          is_active: true,
                        });
                        await loadAllAdminData(token);
                        onCatalogChanged();
                      } catch (err) {
                        setPanelError(
                          err instanceof Error ? err.message : 'Unable to save category.'
                        );
                      }
                    }}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Division
                      </label>
                      <select
                        value={catForm.division}
                        onChange={(e) =>
                          setCatForm((p) => ({
                            ...p,
                            division: e.target.value as ServiceDivision,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="mobile_care">Mobile Care</option>
                        <option value="home_care">Home Care</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Category Name
                      </label>
                      <input
                        type="text"
                        required
                        value={catForm.name}
                        onChange={(e) =>
                          setCatForm((p) => ({ ...p, name: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Description
                      </label>
                      <input
                        type="text"
                        required
                        value={catForm.description}
                        onChange={(e) =>
                          setCatForm((p) => ({ ...p, description: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="flex items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1F3A]">
                        <input
                          type="checkbox"
                          checked={catForm.is_active}
                          onChange={(e) =>
                            setCatForm((p) => ({ ...p, is_active: e.target.checked }))
                          }
                        />
                        Active on Public Site
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      {catForm.id && (
                        <button
                          type="button"
                          onClick={() =>
                            setCatForm({
                              division: 'mobile_care',
                              name: '',
                              description: '',
                              sort_order: 1,
                              is_active: true,
                            })
                          }
                          className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white cursor-pointer"
                        >
                          Cancel Edit
                        </button>
                      )}
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#143058] rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {catForm.id ? 'Update Category' : 'Add Category'}
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {categories.map((cat) => (
                      <div
                        key={cat.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-[#0B1F3A]">
                            {cat.name}{' '}
                            <span className="text-xs font-normal text-slate-500">
                              ({cat.division === 'mobile_care' ? 'Mobile Care' : 'Home Care'} ·{' '}
                              {cat.is_active ? 'Active' : 'Disabled'})
                            </span>
                          </p>
                          <p className="text-xs text-slate-600">{cat.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCatForm({
                              id: cat.id,
                              division: cat.division,
                              name: cat.name,
                              description: cat.description,
                              sort_order: cat.sort_order,
                              is_active: cat.is_active,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Individual Services & Per-Service Warranty Editor */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                      Manage Individual Services &amp; Editable Warranty
                    </h2>
                    <p className="text-xs text-slate-500">
                      Pricing and currency symbols are strictly blocked. Configure warranty duration,
                      coverage, and conditions per service.
                    </p>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const includes = svcForm.includesText
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        await saveAdminService(token, {
                          id: svcForm.id,
                          category_id: svcForm.category_id,
                          name: svcForm.name,
                          short_description: svcForm.short_description,
                          includes,
                          warranty_duration: svcForm.warranty_duration,
                          warranty_coverage: svcForm.warranty_coverage,
                          warranty_conditions: svcForm.warranty_conditions,
                          image_key: svcForm.image_key,
                          sort_order: svcForm.sort_order,
                          is_active: svcForm.is_active,
                        });
                        showSuccess(svcForm.id ? 'Service updated.' : 'Service created.');
                        setSvcForm({
                          category_id: categories[0]?.id || '',
                          name: '',
                          short_description: '',
                          includesText: '',
                          warranty_duration: '',
                          warranty_coverage: '',
                          warranty_conditions: '',
                          image_key: 'mobile_display',
                          sort_order: 1,
                          is_active: true,
                        });
                        await loadAllAdminData(token);
                        onCatalogChanged();
                      } catch (err) {
                        setPanelError(
                          err instanceof Error ? err.message : 'Unable to save service.'
                        );
                      }
                    }}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Category
                      </label>
                      <select
                        value={svcForm.category_id}
                        onChange={(e) =>
                          setSvcForm((p) => ({ ...p, category_id: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.division === 'mobile_care' ? 'Mobile' : 'Home'})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Service Name
                      </label>
                      <input
                        type="text"
                        required
                        value={svcForm.name}
                        onChange={(e) =>
                          setSvcForm((p) => ({ ...p, name: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Short Description (No Prices)
                      </label>
                      <input
                        type="text"
                        required
                        value={svcForm.short_description}
                        onChange={(e) =>
                          setSvcForm((p) => ({
                            ...p,
                            short_description: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        What This Service Includes (One item per line)
                      </label>
                      <textarea
                        rows={3}
                        value={svcForm.includesText}
                        onChange={(e) =>
                          setSvcForm((p) => ({ ...p, includesText: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Warranty Duration (Editable)
                      </label>
                      <input
                        type="text"
                        required
                        value={svcForm.warranty_duration}
                        onChange={(e) =>
                          setSvcForm((p) => ({
                            ...p,
                            warranty_duration: e.target.value,
                          }))
                        }
                        placeholder="e.g., 90 Days Service Warranty"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Card Photo Theme
                      </label>
                      <select
                        value={svcForm.image_key}
                        onChange={(e) =>
                          setSvcForm((p) => ({ ...p, image_key: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="mobile_display">Mobile Display Workbench</option>
                        <option value="mobile_battery">Mobile Battery &amp; Port</option>
                        <option value="home_electrical">Home Electrical Panel</option>
                        <option value="home_appliance">Home AC &amp; Appliance</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Warranty Coverage
                      </label>
                      <input
                        type="text"
                        required
                        value={svcForm.warranty_coverage}
                        onChange={(e) =>
                          setSvcForm((p) => ({
                            ...p,
                            warranty_coverage: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Warranty Conditions &amp; Exclusions
                      </label>
                      <input
                        type="text"
                        required
                        value={svcForm.warranty_conditions}
                        onChange={(e) =>
                          setSvcForm((p) => ({
                            ...p,
                            warranty_conditions: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="flex items-center">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1F3A]">
                        <input
                          type="checkbox"
                          checked={svcForm.is_active}
                          onChange={(e) =>
                            setSvcForm((p) => ({ ...p, is_active: e.target.checked }))
                          }
                        />
                        Service Active
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      {svcForm.id && (
                        <button
                          type="button"
                          onClick={() =>
                            setSvcForm({
                              category_id: categories[0]?.id || '',
                              name: '',
                              short_description: '',
                              includesText: '',
                              warranty_duration: '',
                              warranty_coverage: '',
                              warranty_conditions: '',
                              image_key: 'mobile_display',
                              sort_order: 1,
                              is_active: true,
                            })
                          }
                          className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white cursor-pointer"
                        >
                          Cancel Edit
                        </button>
                      )}
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {svcForm.id ? 'Update Service' : 'Add Service'}
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {services.map((svc) => (
                      <div
                        key={svc.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                      >
                        <div className="max-w-xl">
                          <p className="font-semibold text-[#0B1F3A]">
                            {svc.name}{' '}
                            <span className="text-xs font-normal text-slate-500">
                              ({svc.is_active ? 'Active' : 'Disabled'})
                            </span>
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Warranty: {svc.warranty_duration}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSvcForm({
                              id: svc.id,
                              category_id: svc.category_id,
                              name: svc.name,
                              short_description: svc.short_description,
                              includesText: svc.includes.join('\n'),
                              warranty_duration: svc.warranty_duration,
                              warranty_coverage: svc.warranty_coverage,
                              warranty_conditions: svc.warranty_conditions,
                              image_key: svc.image_key || 'mobile_display',
                              sort_order: svc.sort_order,
                              is_active: svc.is_active,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 3. Appointment Slots & Availability Tab */}
            {activeTab === 'slots' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-6">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    Manage Appointment Slot Availability
                  </h2>
                  <p className="text-xs text-slate-500">
                    Adjust daily capacity per slot or close specific dates/time windows.
                  </p>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                  {slots.map((slot) => (
                    <div
                      key={slot.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-sm"
                    >
                      <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                        {slot.slot_label}
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="text-xs text-slate-600 flex items-center gap-1.5">
                          Daily Capacity:
                          <input
                            type="number"
                            min={1}
                            max={25}
                            defaultValue={slot.max_bookings_per_day}
                            onBlur={async (e) => {
                              const val = Number.parseInt(e.target.value, 10);
                              if (!Number.isInteger(val) || val === slot.max_bookings_per_day) return;
                              try {
                                await updateAdminSlot(token, slot.id, {
                                  max_bookings_per_day: val,
                                  is_active: slot.is_active,
                                });
                                showSuccess(`Updated capacity for ${slot.slot_label}.`);
                                loadAllAdminData(token);
                              } catch (err) {
                                setPanelError(err instanceof Error ? err.message : 'Update failed.');
                              }
                            }}
                            className="w-16 rounded border border-slate-300 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updateAdminSlot(token, slot.id, {
                                max_bookings_per_day: slot.max_bookings_per_day,
                                is_active: !slot.is_active,
                              });
                              showSuccess(
                                `${slot.slot_label} ${
                                  !slot.is_active ? 'enabled' : 'disabled'
                                }.`
                              );
                              loadAllAdminData(token);
                            } catch (err) {
                              setPanelError(err instanceof Error ? err.message : 'Update failed.');
                            }
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                            slot.is_active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-300 bg-slate-100 text-slate-700'
                          }`}
                        >
                          {slot.is_active ? 'Active' : 'Disabled'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Block Specific Date / Slot */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await addAdminBlockedDate(token, {
                        blocked_date: blockDateInput,
                        slot_id: blockSlotId || null,
                        reason: blockReason || null,
                      });
                      setBlockDateInput('');
                      setBlockSlotId('');
                      setBlockReason('');
                      showSuccess('Date availability block added.');
                      loadAllAdminData(token);
                    } catch (err) {
                      setPanelError(
                        err instanceof Error ? err.message : 'Unable to add blocked date.'
                      );
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Block Date
                    </label>
                    <input
                      type="date"
                      required
                      value={blockDateInput}
                      onChange={(e) => setBlockDateInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Scope
                    </label>
                    <select
                      value={blockSlotId}
                      onChange={(e) => setBlockSlotId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                    >
                      <option value="">Entire Day Closed</option>
                      {slots.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.slot_label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Reason (Optional)
                    </label>
                    <input
                      type="text"
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      placeholder="e.g., Public Holiday"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      className="w-full py-2 px-3 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                    >
                      Block Slot / Date
                    </button>
                  </div>
                </form>

                {blockedDates.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#0B1F3A]">
                      Active Date Blocks
                    </h3>
                    {blockedDates.map((blk) => {
                      const matchedSlot = slots.find((s) => s.id === blk.slot_id);
                      return (
                        <div
                          key={blk.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                              {blk.blocked_date}
                            </span>{' '}
                            · {matchedSlot ? matchedSlot.slot_label : 'Entire Day'}
                            {blk.reason ? ` (${blk.reason})` : ''}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeAdminBlockedDate(token, blk.id);
                              showSuccess('Removed date block.');
                              loadAllAdminData(token);
                            }}
                            className="text-red-700 hover:underline cursor-pointer"
                          >
                            Unblock
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 4. Global Warranty Policy Tab */}
            {activeTab === 'warranty' && warranty && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await saveAdminWarrantySettings(token, warrantyDraft);
                    showSuccess('Global Service Warranty terms saved.');
                    await loadAllAdminData(token);
                    onCatalogChanged();
                  } catch (err) {
                    setPanelError(
                      err instanceof Error ? err.message : 'Failed to save warranty terms.'
                    );
                  }
                }}
                className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    Edit Global Service Warranty Terms
                  </h2>
                  <p className="text-xs text-slate-500">
                    Displayed in the Service Warranty Guaranteed section on the public storefront.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Headline
                  </label>
                  <input
                    type="text"
                    required
                    value={warrantyDraft.headline}
                    onChange={(e) =>
                      setWarrantyDraft((p) => ({ ...p, headline: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Summary
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={warrantyDraft.summary}
                    onChange={(e) =>
                      setWarrantyDraft((p) => ({ ...p, summary: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    General Terms &amp; Exclusions
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={warrantyDraft.general_terms}
                    onChange={(e) =>
                      setWarrantyDraft((p) => ({ ...p, general_terms: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Warranty Claim Process
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={warrantyDraft.claim_process}
                    onChange={(e) =>
                      setWarrantyDraft((p) => ({ ...p, claim_process: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                >
                  Save Warranty Policy
                </button>
              </form>
            )}

            {/* 5. Reviews & Private Photo Moderation Tab */}
            {activeTab === 'reviews' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    Customer Reviews &amp; Photo Moderation ({reviews.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    New feedback remains pending until approved. Photos stay private until you
                    approve the review.
                  </p>
                </div>

                {reviews.length === 0 ? (
                  <p className="text-sm text-slate-600 py-4">
                    No customer reviews have been submitted yet.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl border border-slate-200 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-sm text-[#0B1F3A]">
                              {rev.display_name} · {rev.locality} ({rev.rating}/5 stars)
                            </p>
                            <p className="text-xs text-slate-500">
                              Consent Given: {rev.consent_given ? 'Yes' : 'No'} · Status:{' '}
                              <strong>{rev.is_approved ? 'Approved & Public' : 'Pending'}</strong>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {!rev.is_approved ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await moderateAdminReview(token, rev.id, 'approve');
                                  showSuccess('Review approved for public display.');
                                  loadAllAdminData(token);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                              >
                                Approve &amp; Publish
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  await moderateAdminReview(token, rev.id, 'hide');
                                  showSuccess('Review hidden from public site.');
                                  loadAllAdminData(token);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                              >
                                Unpublish
                              </button>
                            )}
                            {rev.photo_path && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await moderateAdminReview(token, rev.id, 'remove_photo');
                                  showSuccess('Customer photo deleted from storage.');
                                  loadAllAdminData(token);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-amber-900 border border-amber-300 bg-amber-50 rounded-lg cursor-pointer"
                              >
                                Remove Photo
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await moderateAdminReview(token, rev.id, 'delete');
                                showSuccess('Review deleted.');
                                loadAllAdminData(token);
                              }}
                              aria-label="Delete review"
                              className="p-1.5 text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <p className="text-sm text-slate-700">{rev.feedback}</p>

                        {rev.photo_url && (
                          <img
                            src={rev.photo_url}
                            alt={`Submitted review photo from ${rev.display_name}`}
                            className="max-h-48 rounded-lg border border-slate-200 object-cover"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 6. Audit Logs Tab */}
            {activeTab === 'audit' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    Admin Audit Logs
                  </h2>
                  <p className="text-xs text-slate-500">
                    Immutable activity trail for owner sign-ins, booking updates, catalog changes,
                    and moderation actions.
                  </p>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Timestamp</th>
                        <th className="px-3 py-2.5 font-semibold">Action</th>
                        <th className="px-3 py-2.5 font-semibold">Target</th>
                        <th className="px-3 py-2.5 font-semibold">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 font-semibold text-[#0B1F3A]">
                            {log.action}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700">
                            {log.target_type}
                            {log.target_id ? ` (${log.target_id})` : ''}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {JSON.stringify(log.details)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 7. Supabase Connection, MFA & SQL Migrations Tab */}
            {activeTab === 'supabase' && (
              <div className="space-y-6">
                <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    Supabase Connection &amp; MFA Status
                  </h2>

                  {health && (
                    <div
                      className={`rounded-lg border p-4 text-sm ${
                        health.databaseConnected
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                          : 'border-amber-200 bg-amber-50 text-amber-950'
                      }`}
                    >
                      <p className="font-bold">
                        {health.databaseConnected
                          ? 'Supabase PostgreSQL Verified & Connected'
                          : 'Supabase Not Connected Yet (Preview Mode Active)'}
                      </p>
                      <p className="text-xs mt-1">{health.message}</p>
                    </div>
                  )}

                  {adminInfo.mode === 'local_preview' && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2">
                          <KeyRound className="w-4 h-4 text-orange-600" />
                          <span className="text-sm font-bold text-[#0B1F3A]">
                            Owner 2-Factor Authentication (TOTP MFA)
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await toggleAdminMfa(token, true);
                                setMfaSetupSecret(res);
                                showSuccess('Generated new TOTP MFA secret.');
                              } catch (err) {
                                setPanelError(
                                  err instanceof Error ? err.message : 'MFA toggle failed.'
                                );
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg cursor-pointer"
                          >
                            Rotate / Enable TOTP
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await toggleAdminMfa(token, false);
                              setMfaSetupSecret(null);
                              showSuccess('Local preview TOTP disabled.');
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 bg-white rounded-lg cursor-pointer"
                          >
                            Disable
                          </button>
                        </div>
                      </div>
                      {mfaSetupSecret?.totpSecret && (
                        <div className="text-xs space-y-1">
                          <p className="text-slate-700">
                            Scan or enter this Base32 key in your authenticator app:
                          </p>
                          <p className="font-mono font-bold bg-white border border-slate-200 px-3 py-2 rounded select-all">
                            {mfaSetupSecret.totpSecret}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                      Supabase SQL Migrations (Copy &amp; Run in Supabase SQL Editor)
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      Execute these 3 migrations in order inside your Supabase project, then set{' '}
                      <code className="font-mono">SUPABASE_URL</code>,{' '}
                      <code className="font-mono">SUPABASE_ANON_KEY</code>, and{' '}
                      <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> in server
                      Secrets. See <code className="font-mono">SUPABASE_SETUP.md</code> for the
                      owner UUID link command.
                    </p>
                  </div>

                  {migrations.map((mig) => (
                    <div key={mig.filename} className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[#0B1F3A]">
                          {mig.filename}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(mig.sql);
                            setCopiedFile(mig.filename);
                            setTimeout(() => setCopiedFile(null), 2000);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-300 rounded cursor-pointer"
                        >
                          {copiedFile === mig.filename ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy SQL
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-4 text-[11px] font-mono bg-slate-950 text-slate-100 overflow-x-auto max-h-56">
                        {mig.sql}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
