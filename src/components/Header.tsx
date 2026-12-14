import { useState } from 'react';
import { Menu, X } from 'lucide-react';

interface HeaderProps {
  activeView: 'home' | 'admin';
  onNavigate: (view: 'home' | 'admin', sectionId?: string) => void;
}

export function Header({ activeView, onNavigate }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLinkClick = (sectionId?: string) => {
    setMobileMenuOpen(false);
    onNavigate('home', sectionId);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark Only */}
        <button
          type="button"
          onClick={() => handleLinkClick()}
          className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#0B1F3A] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded"
        >
          MR ENGINEER
        </button>

        {/* Zone 2: 5 Clean Single-Line Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700"
        >
          <button
            type="button"
            onClick={() => handleLinkClick('mobile-care')}
            className="hover:text-[#0B1F3A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-2"
          >
            Mobile Care
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('home-care')}
            className="hover:text-[#0B1F3A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-2"
          >
            Home Care
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('warranty')}
            className="hover:text-[#0B1F3A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-2"
          >
            Warranty
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('reviews')}
            className="hover:text-[#0B1F3A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-2"
          >
            Reviews
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onNavigate(activeView === 'admin' ? 'home' : 'admin');
            }}
            className={`hover:text-[#0B1F3A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-2 ${
              activeView === 'admin' ? 'text-orange-600 font-semibold' : ''
            }`}
          >
            {activeView === 'admin' ? 'Public Site' : 'Owner Portal'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleLinkClick('book-service')}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 focus-visible:ring-offset-2"
          >
            Book a Service
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-1">
          <button
            type="button"
            onClick={() => handleLinkClick('mobile-care')}
            className="block w-full text-left px-3 py-3 text-base font-medium text-slate-800 hover:bg-slate-50 rounded-lg"
          >
            Mobile Care
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('home-care')}
            className="block w-full text-left px-3 py-3 text-base font-medium text-slate-800 hover:bg-slate-50 rounded-lg"
          >
            Home Care
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('warranty')}
            className="block w-full text-left px-3 py-3 text-base font-medium text-slate-800 hover:bg-slate-50 rounded-lg"
          >
            Service Warranty
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('reviews')}
            className="block w-full text-left px-3 py-3 text-base font-medium text-slate-800 hover:bg-slate-50 rounded-lg"
          >
            Customer Reviews
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onNavigate(activeView === 'admin' ? 'home' : 'admin');
            }}
            className="block w-full text-left px-3 py-3 text-base font-medium text-slate-800 hover:bg-slate-50 rounded-lg"
          >
            {activeView === 'admin' ? 'Public Site' : 'Owner Portal'}
          </button>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => handleLinkClick('book-service')}
              className="w-full py-3 px-4 text-center text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
            >
              Book a Service
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
