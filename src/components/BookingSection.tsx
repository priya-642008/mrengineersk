import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  Phone,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchChallenge,
  fetchSlotAvailability,
  submitBooking,
  type BookingConfirmation,
  type ChallengeResponse,
} from '../lib/api';
import type { ServiceCategory, ServiceItem, SlotAvailability } from '../types/domain';

interface BookingSectionProps {
  categories: ServiceCategory[];
  services: ServiceItem[];
  preselectedCategoryId?: string;
  preselectedServiceId?: string;
}

function getTodayDateString(): string {
  const now = new Date();
  const istMs = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + istMs).toISOString().slice(0, 10);
}

function getMaxDateString(): string {
  const today = new Date(`${getTodayDateString()}T00:00:00Z`);
  today.setUTCDate(today.getUTCDate() + 30);
  return today.toISOString().slice(0, 10);
}

export function BookingSection({
  categories,
  services,
  preselectedCategoryId,
  preselectedServiceId,
}: BookingSectionProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(getTodayDateString);
  const [slotId, setSlotId] = useState('');
  const [notes, setNotes] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [slots, setSlots] = useState<SlotAvailability[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState('');

  const [challenge, setChallenge] = useState<ChallengeResponse | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  useEffect(() => {
    if (preselectedCategoryId) {
      setCategoryId(preselectedCategoryId);
    } else if (!categoryId && categories.length > 0) {
      setCategoryId(categories[0].id);
    }
  }, [preselectedCategoryId, categories, categoryId]);

  const filteredServices = useMemo(
    () => services.filter((s) => s.category_id === categoryId),
    [services, categoryId]
  );

  useEffect(() => {
    if (
      preselectedServiceId &&
      filteredServices.some((s) => s.id === preselectedServiceId)
    ) {
      setServiceId(preselectedServiceId);
      return;
    }
    if (filteredServices.length > 0 && !filteredServices.some((s) => s.id === serviceId)) {
      setServiceId(filteredServices[0].id);
    } else if (filteredServices.length === 0) {
      setServiceId('');
    }
  }, [preselectedServiceId, filteredServices, serviceId]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === serviceId) || null,
    [services, serviceId]
  );

  const loadSlots = async (dateStr: string) => {
    setSlotsLoading(true);
    setSlotsError('');
    try {
      const data = await fetchSlotAvailability(dateStr);
      setSlots(data.slots);
      const firstOpen = data.slots.find((s) => !s.is_blocked && s.remaining_count > 0);
      setSlotId((prev) => {
        const stillValid = data.slots.find(
          (s) => s.slot_id === prev && !s.is_blocked && s.remaining_count > 0
        );
        return stillValid ? prev : firstOpen?.slot_id || '';
      });
    } catch (err) {
      setSlotsError(err instanceof Error ? err.message : 'Unable to load slots.');
    } finally {
      setSlotsLoading(false);
    }
  };

  const refreshChallenge = async () => {
    try {
      const c = await fetchChallenge();
      setChallenge(c);
      setChallengeAnswer('');
    } catch {
      // Ignored; retry on submit
    }
  };

  useEffect(() => {
    loadSlots(appointmentDate);
  }, [appointmentDate]);

  useEffect(() => {
    refreshChallenge();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!challenge) {
      await refreshChallenge();
      setSubmitError('Please answer the verification question and submit again.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitBooking({
        customer_name: customerName,
        phone,
        address,
        category_id: categoryId,
        service_id: serviceId,
        appointment_date: appointmentDate,
        slot_id: slotId,
        notes: notes || undefined,
        challenge_token: challenge.token,
        challenge_answer: challengeAnswer,
        website: honeypot,
      });
      setConfirmation(res.booking);
      loadSlots(appointmentDate);
      refreshChallenge();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Booking submission failed.');
      refreshChallenge();
    } finally {
      setSubmitting(false);
    }
  };

  const resetFormForNewBooking = () => {
    setConfirmation(null);
    setCustomerName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setSubmitError('');
    refreshChallenge();
    loadSlots(appointmentDate);
  };

  return (
    <section id="book-service" className="bg-slate-50 py-14 sm:py-16 border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Context & Pre-Booking Guarantees */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-sm font-semibold text-orange-600 mb-2">
                Doorstep Appointment Booking · Tiruppur
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B1F3A] [text-wrap:balance]">
                Schedule Your Mobile or Home Care Visit
              </h2>
              <p className="text-slate-600 text-base mt-3 leading-relaxed">
                Select your required service, inspect the applicable warranty terms, and lock in an
                available doorstep appointment slot.
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Banknote className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                    Cash on Delivery (COD) Only
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Zero advance online payment, UPI checkout, or card entry on this site. Pay in
                    cash after service completion.
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#0B1F3A] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                    Service Warranty Guaranteed
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Every booking captures the active warranty duration, coverage, and conditions
                    for your selected service.
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-start gap-3">
                <Phone className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                    Direct Helpline: 9629422716
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Need urgent assistance or want to reschedule? Call or WhatsApp 9629422716 with
                    your Booking ID.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Form / Confirmation Card */}
          <div className="lg:col-span-7">
            {confirmation ? (
              <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-6">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-7 h-7 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-emerald-700">
                      Booking Recorded · Cash on Delivery
                    </p>
                    <h3 className="font-display text-2xl font-extrabold text-[#0B1F3A] mt-0.5">
                      Appointment Confirmed
                    </h3>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0B1F3A] text-white p-5">
                  <p className="text-xs text-slate-300">Unique Booking ID (Save for Helpline &amp; Warranty)</p>
                  <p className="font-mono text-2xl font-bold tracking-wide text-orange-400 mt-1 tabular-nums">
                    {confirmation.booking_code}
                  </p>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-t border-b border-slate-200 py-5">
                  <div>
                    <dt className="text-xs text-slate-500">Service Category</dt>
                    <dd className="font-semibold text-[#0B1F3A] mt-0.5">
                      {confirmation.category_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Selected Service</dt>
                    <dd className="font-semibold text-[#0B1F3A] mt-0.5">
                      {confirmation.service_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Appointment Date</dt>
                    <dd className="font-semibold text-[#0B1F3A] mt-0.5 tabular-nums">
                      {confirmation.appointment_date}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Appointment Slot</dt>
                    <dd className="font-semibold text-[#0B1F3A] mt-0.5 tabular-nums">
                      {confirmation.appointment_slot}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Applicable Service Warranty</dt>
                    <dd className="text-slate-700 mt-0.5">{confirmation.warranty_snapshot}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Payment Method</dt>
                    <dd className="font-semibold text-[#0B1F3A] mt-0.5">
                      Cash on Delivery (COD) Only
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={resetFormForNewBooking}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                  >
                    Book Another Service
                  </button>
                  <a
                    href={`https://wa.me/919629422716?text=${encodeURIComponent(
                      `Hello MR ENGINEER, my Booking ID is ${confirmation.booking_code} for ${confirmation.service_name} on ${confirmation.appointment_date} (${confirmation.appointment_slot}).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 text-sm font-semibold text-[#0B1F3A] border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    Share ID on WhatsApp
                  </a>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-5"
                noValidate
              >
                {/* Honeypot anti-spam trap */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="booking-website">Website</label>
                  <input
                    id="booking-website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="booking-name"
                      className="block text-sm font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      1. Full Name <span className="text-orange-600">*</span>
                    </label>
                    <input
                      id="booking-name"
                      type="text"
                      required
                      maxLength={100}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g., Karthik Subramanian"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="booking-phone"
                      className="block text-sm font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      2. Mobile Number <span className="text-orange-600">*</span>
                    </label>
                    <input
                      id="booking-phone"
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit mobile number"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 font-mono tabular-nums focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="booking-address"
                    className="block text-sm font-semibold text-[#0B1F3A] mb-1.5"
                  >
                    3. Complete Doorstep Address (Tiruppur){' '}
                    <span className="text-orange-600">*</span>
                  </label>
                  <textarea
                    id="booking-address"
                    rows={2}
                    required
                    maxLength={400}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Door No., Street, Area (e.g. Avinashi Road / Kumaran Nagar), Landmark, Tiruppur"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="booking-category"
                      className="block text-sm font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      4. Service Category <span className="text-orange-600">*</span>
                    </label>
                    <select
                      id="booking-category"
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20"
                    >
                      <optgroup label="Mobile Care">
                        {categories
                          .filter((c) => c.division === 'mobile_care')
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </optgroup>
                      <optgroup label="Home Care">
                        {categories
                          .filter((c) => c.division === 'home_care')
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </optgroup>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="booking-service"
                      className="block text-sm font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      5. Specific Service <span className="text-orange-600">*</span>
                    </label>
                    <select
                      id="booking-service"
                      value={serviceId}
                      onChange={(e) => setServiceId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20"
                    >
                      {filteredServices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Pre-Booking Applicable Warranty Preview */}
                {selectedService && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-[#0B1F3A]">
                      <ShieldCheck className="w-4 h-4 text-orange-600 shrink-0" />
                      <span>Applicable Warranty Terms for {selectedService.name}</span>
                    </div>
                    <p className="text-slate-700">
                      <strong>Duration:</strong> {selectedService.warranty_duration}
                    </p>
                    <p className="text-slate-700">
                      <strong>Coverage:</strong> {selectedService.warranty_coverage}
                    </p>
                    <p className="text-slate-600">
                      <strong>Conditions:</strong> {selectedService.warranty_conditions}
                    </p>
                  </div>
                )}

                {/* Preserved Appointment Date & Time Slot Selector */}
                <div className="space-y-3 pt-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label
                      htmlFor="booking-date"
                      className="flex items-center gap-2 text-sm font-semibold text-[#0B1F3A]"
                    >
                      <Calendar className="w-4 h-4 text-orange-600" />
                      <span>
                        6. Appointment Date &amp; Time Slot{' '}
                        <span className="text-orange-600">*</span>
                      </span>
                    </label>
                    <input
                      id="booking-date"
                      type="date"
                      min={getTodayDateString()}
                      max={getMaxDateString()}
                      value={appointmentDate}
                      onChange={(e) => setAppointmentDate(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                    />
                  </div>

                  {slotsLoading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {[1, 2, 3, 4].map((n) => (
                        <div
                          key={n}
                          className="h-14 rounded-lg border border-slate-200 bg-slate-100 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : slotsError ? (
                    <p className="text-sm text-red-700">{slotsError}</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {slots.map((slot) => {
                        const unavailable = slot.is_blocked || slot.remaining_count <= 0;
                        const isSelected = slotId === slot.slot_id && !unavailable;
                        return (
                          <button
                            key={slot.slot_id}
                            type="button"
                            disabled={unavailable}
                            onClick={() => setSlotId(slot.slot_id)}
                            className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              isSelected
                                ? 'border-orange-600 bg-orange-50 text-[#0B1F3A]'
                                : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold font-mono tabular-nums">
                                <Clock className="w-3.5 h-3.5 text-orange-600" />
                                {slot.slot_label}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {slot.is_blocked
                                ? 'Slot closed by admin'
                                : slot.remaining_count <= 0
                                  ? 'Slot full'
                                  : `Available · ${slot.remaining_count} of ${slot.max_bookings_per_day} open`}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-notes"
                    className="block text-sm font-semibold text-[#0B1F3A] mb-1.5"
                  >
                    Device Model / Issue Notes (Optional)
                  </label>
                  <input
                    id="booking-notes"
                    type="text"
                    maxLength={240}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Phone model name or appliance issue"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20"
                  />
                </div>

                {/* Anti-Spam Human Verification */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="booking-captcha"
                      className="block text-xs font-semibold text-[#0B1F3A]"
                    >
                      Spam Protection Verification
                    </label>
                    <p className="text-sm text-slate-700 mt-0.5">
                      {challenge ? challenge.question : 'Loading check...'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="booking-captcha"
                      type="text"
                      inputMode="numeric"
                      required
                      value={challengeAnswer}
                      onChange={(e) => setChallengeAnswer(e.target.value)}
                      placeholder="Answer"
                      className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={refreshChallenge}
                      aria-label="Refresh verification question"
                      className="p-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                  >
                    {submitError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                  <p className="text-xs text-slate-600">
                    Payment Method: <strong className="text-[#0B1F3A]">Cash on Delivery (COD)</strong>
                  </p>
                  <button
                    type="submit"
                    disabled={submitting || !slotId}
                    className="px-6 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {submitting ? 'Confirming Booking...' : 'Confirm COD Booking'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
