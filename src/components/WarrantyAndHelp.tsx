import { useState } from 'react';
import { MessageCircle, Phone, ShieldCheck, X } from 'lucide-react';
import { BRAND_IMAGES, ResilientImage } from '../lib/images';
import type { WarrantySettings } from '../types/domain';

interface WarrantyAndHelpProps {
  warranty: WarrantySettings | null;
  onBookService: () => void;
  onOpenAdmin: () => void;
}

export function WarrantyAndHelp({
  warranty,
  onBookService,
  onOpenAdmin,
}: WarrantyAndHelpProps) {
  const [privacyOpen, setPrivacyOpen] = useState(false);

  return (
    <>
      {/* Service Warranty Guaranteed Section */}
      <section id="warranty" className="bg-[#0B1F3A] text-white py-14 sm:py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-orange-400">
                <ShieldCheck className="w-5 h-5" />
                <span>Every Repair Covered</span>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                {warranty?.headline || 'Service Warranty Guaranteed'}
              </h2>

              <p className="text-slate-200 text-base leading-relaxed">
                {warranty?.summary ||
                  'Every mobile repair and home care job performed by MR ENGINEER in Tiruppur carries written service warranty terms confirmed clearly before work begins.'}
              </p>

              <div className="space-y-4 pt-2 border-t border-white/15 text-sm">
                <div>
                  <h3 className="font-display font-bold text-orange-300 text-xs mb-1">
                    General Terms &amp; Exclusions
                  </h3>
                  <p className="text-slate-200 leading-relaxed">
                    {warranty?.general_terms ||
                      'Warranty duration, component coverage, and conditions are editable per service and confirmed prior to repair.'}
                  </p>
                </div>
                <div>
                  <h3 className="font-display font-bold text-orange-300 text-xs mb-1">
                    How to Claim Your Warranty
                  </h3>
                  <p className="text-slate-200 leading-relaxed">
                    {warranty?.claim_process ||
                      'Call or WhatsApp 9629422716 with your unique MR ENGINEER Booking ID.'}
                  </p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onBookService}
                  className="px-5 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors cursor-pointer"
                >
                  Book With Warranty Protection
                </button>
                <a
                  href="tel:9629422716"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white border border-white/25 hover:bg-white/10 rounded-lg transition-colors"
                >
                  <Phone className="w-4 h-4 text-orange-400" />
                  Helpline: 9629422716
                </a>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-white/15 bg-slate-900 min-h-[260px]">
              <ResilientImage
                src={BRAND_IMAGES.workshop}
                alt="MR ENGINEER diagnostic and quality-checked service center for Tiruppur doorstep repairs"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Direct Customer Helpline Band */}
      <section className="bg-slate-50 border-b border-slate-200 py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-orange-600">
              Tiruppur Customer Helpline · Calls, WhatsApp &amp; Bookings
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B1F3A] mt-1">
              Need Immediate Help? Reach MR ENGINEER at 9629422716
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href="tel:9629422716"
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-[#143058] rounded-lg transition-colors whitespace-nowrap"
            >
              <Phone className="w-4 h-4 text-orange-400" />
              Call Now: 9629422716
            </a>
            <a
              href="https://wa.me/919629422716"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp Chat: 9629422716
            </a>
          </div>
        </div>
      </section>

      {/* Professional Footer */}
      <footer className="bg-white text-slate-600 py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-slate-200">
            <div className="md:col-span-5 space-y-2">
              <p className="font-display text-lg font-extrabold text-[#0B1F3A]">
                MR ENGINEER
              </p>
              <p className="text-sm text-slate-600">
                Your Trusted Partner for Mobile &amp; Home Care. Doorstep Mobile Care and Home
                Care services across Tiruppur, Tamil Nadu, India.
              </p>
              <p className="text-xs text-slate-500">
                Service Warranty Guaranteed · Cash on Delivery (COD) Only
              </p>
            </div>

            <div className="md:col-span-3 space-y-2 text-sm">
              <h3 className="font-display font-bold text-[#0B1F3A] text-sm">Services</h3>
              <ul className="space-y-1.5">
                <li>
                  <a href="#mobile-care" className="hover:text-[#0B1F3A] hover:underline">
                    Mobile Care (Tiruppur)
                  </a>
                </li>
                <li>
                  <a href="#home-care" className="hover:text-[#0B1F3A] hover:underline">
                    Home Care (Tiruppur)
                  </a>
                </li>
                <li>
                  <a href="#book-service" className="hover:text-[#0B1F3A] hover:underline">
                    Doorstep Slot Booking
                  </a>
                </li>
                <li>
                  <a href="#warranty" className="hover:text-[#0B1F3A] hover:underline">
                    Service Warranty Terms
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-2 text-sm">
              <h3 className="font-display font-bold text-[#0B1F3A] text-sm">
                Customer Helpline &amp; Legal
              </h3>
              <p>
                Phone / WhatsApp:{' '}
                <a
                  href="tel:9629422716"
                  className="font-mono font-semibold text-[#0B1F3A] hover:underline tabular-nums"
                >
                  9629422716
                </a>
              </p>
              <p>Service Area: Tiruppur, Tamil Nadu</p>
              <div className="pt-1 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setPrivacyOpen(true)}
                  className="text-sm font-medium text-[#0B1F3A] hover:text-orange-600 underline underline-offset-4 cursor-pointer"
                >
                  Privacy Policy &amp; Data Protection
                </button>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="text-sm font-medium text-slate-500 hover:text-[#0B1F3A] cursor-pointer"
                >
                  Owner Admin Portal
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} MR ENGINEER, Tiruppur. All rights reserved.</p>
            <p>English-only service portal · COD only · Customer data protected with RLS</p>
          </div>
        </div>
      </footer>

      {/* Privacy Policy Modal */}
      {privacyOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-policy-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h2
                id="privacy-policy-title"
                className="font-display text-xl font-bold text-[#0B1F3A]"
              >
                MR ENGINEER — Customer Privacy Policy
              </h2>
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                aria-label="Close privacy policy"
                className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm text-slate-700 leading-relaxed">
              <div>
                <h3 className="font-display font-bold text-[#0B1F3A] mb-1">
                  1. Information We Collect
                </h3>
                <p>
                  We collect only the essential details needed to deliver doorstep Mobile Care
                  and Home Care services in Tiruppur: your full name, 10-digit mobile number,
                  doorstep service address, chosen service category, appointment date and time
                  slot, and optional review feedback/photos when you explicitly submit them.
                </p>
              </div>

              <div>
                <h3 className="font-display font-bold text-[#0B1F3A] mb-1">
                  2. Where Customer Data Is Stored &amp; Protected
                </h3>
                <p>
                  Customer booking records are stored in a protected PostgreSQL database with
                  Row Level Security (RLS) enabled. Public visitors cannot read or query other
                  customers&apos; bookings, phone numbers, or addresses. Optional review photos
                  are validated server-side and stored in a private storage bucket accessible
                  only to the authorised owner administrator until approved for display.
                </p>
              </div>

              <div>
                <h3 className="font-display font-bold text-[#0B1F3A] mb-1">
                  3. How We Use Your Data
                </h3>
                <p>
                  Your details are used strictly to dispatch technicians to your Tiruppur
                  address, confirm appointment slots, provide customer helpline support, and
                  honor Service Warranty Guaranteed claims. We do not sell, rent, or share
                  customer contact numbers or addresses with third-party marketers.
                </p>
              </div>

              <div>
                <h3 className="font-display font-bold text-[#0B1F3A] mb-1">
                  4. Retention &amp; Deletion Requests
                </h3>
                <p>
                  Booking records are retained for warranty verification and service history.
                  You may request inspection, correction, or deletion of your personal booking
                  or review data at any time by calling or WhatsApping our helpline at{' '}
                  <strong className="text-[#0B1F3A]">9629422716</strong> with your Booking ID.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
