import { ArrowRight, MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { BRAND_IMAGES, ResilientImage } from '../lib/images';

interface HeroProps {
  onExploreServices: () => void;
  onBookService: () => void;
}

export function Hero({ onExploreServices, onBookService }: HeroProps) {
  return (
    <section className="bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-12 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Focal Column */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 flex flex-col justify-center"
          >
            <p className="text-sm font-semibold text-orange-600 mb-3">
              MR ENGINEER · Doorstep Service Across Tiruppur, Tamil Nadu
            </p>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.85rem] font-extrabold tracking-tight text-[#0B1F3A] leading-[1.12] [text-wrap:balance] mb-4">
              Your Trusted Partner for Mobile &amp; Home Care
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-6">
              Trained technicians come directly to your home or workplace in Tiruppur for
              precision <strong className="text-[#0B1F3A] font-semibold">Mobile Care</strong>{' '}
              and dependable <strong className="text-[#0B1F3A] font-semibold">Home Care</strong>{' '}
              repairs—backed by clear pre-repair terms and{' '}
              <strong className="text-[#0B1F3A] font-semibold">Service Warranty Guaranteed</strong>.
            </p>

            {/* Primary & Secondary Action Row */}
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <button
                type="button"
                onClick={onBookService}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 focus-visible:ring-offset-2"
              >
                Book a Service
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onExploreServices}
                className="inline-flex items-center justify-center px-5 py-3 text-sm font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A]"
              >
                Explore Services
              </button>
            </div>

            {/* Direct Helpline Actions */}
            <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center gap-3">
              <a
                href="tel:9629422716"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-[#143058] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Phone className="w-4 h-4 text-orange-400" />
                Call Now: 9629422716
              </a>

              <a
                href="https://wa.me/919629422716?text=Hello%20MR%20ENGINEER%2C%20I%20would%20like%20to%20book%20a%20doorstep%20service%20in%20Tiruppur."
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 text-emerald-700" />
                WhatsApp: 9629422716
              </a>
            </div>
          </motion.div>

          {/* Right Media Column */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[280px] lg:min-h-[420px]"
          >
            <ResilientImage
              src={BRAND_IMAGES.hero}
              alt="MR ENGINEER technician performing doorstep diagnostic service in Tiruppur"
              className="w-full h-full lg:h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B1F3A]/90 via-[#0B1F3A]/45 to-transparent p-5 sm:p-6">
              <div className="flex items-center gap-2.5 text-white">
                <ShieldCheck className="w-5 h-5 text-orange-400 shrink-0" />
                <p className="text-sm font-semibold">
                  Service Warranty Guaranteed · Cash on Delivery Only
                </p>
              </div>
              <p className="text-xs text-slate-200 mt-1">
                Serving Avinashi Road, Palladam Road, Kangeyam Road, Kumaran Road &amp; all Tiruppur neighborhoods
              </p>
            </div>
          </motion.div>
        </div>

        {/* Full-Width 4-Column Trust & Scope Strip */}
        <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
              01. Mobile Care
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Screen replacement, battery service, charging ports, speakers, and OS diagnostics at your doorstep.
            </p>
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
              02. Home Care
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Electrical switchboards, MCB repair, AC deep servicing, plumbing fixes, and appliance maintenance.
            </p>
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
              03. Service Warranty Guaranteed
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Written warranty coverage and conditions are displayed clearly for each service before you book.
            </p>
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
              04. Cash on Delivery (COD)
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              No online checkout or prepayment required. Inspect the completed work first and settle directly in cash.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
