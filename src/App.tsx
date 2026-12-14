import { useCallback, useEffect, useState } from 'react';
import { BookingSection } from './components/BookingSection';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ReviewsSection } from './components/ReviewsSection';
import { ServiceCatalog } from './components/ServiceCatalog';
import { WarrantyAndHelp } from './components/WarrantyAndHelp';
import { AdminDashboard } from './components/AdminDashboard';
import { fetchPublicCatalog } from './lib/api';
import type { ServiceCategory, ServiceItem, WarrantySettings } from './types/domain';

export default function App() {
  const [activeView, setActiveView] = useState<'home' | 'admin'>(() =>
    window.location.pathname === '/admin' ? 'admin' : 'home'
  );
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [warranty, setWarranty] = useState<WarrantySettings | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [preselectedCategoryId, setPreselectedCategoryId] = useState<string | undefined>();
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | undefined>();

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const data = await fetchPublicCatalog();
      setCategories(data.categories);
      setServices(data.services);
      setWarranty(data.warrantySettings);
    } catch {
      // Handled by empty/retry UI
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const scrollToSection = (sectionId: string) => {
    requestAnimationFrame(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const handleNavigate = (view: 'home' | 'admin', sectionId?: string) => {
    setActiveView(view);
    const nextPath = view === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    if (view === 'home' && sectionId) {
      setTimeout(() => scrollToSection(sectionId), 40);
    } else if (!sectionId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectServiceForBooking = (categoryId: string, serviceId: string) => {
    setPreselectedCategoryId(categoryId);
    setPreselectedServiceId(serviceId);
    scrollToSection('book-service');
  };

  useEffect(() => {
    const onPopState = () => {
      setActiveView(window.location.pathname === '/admin' ? 'admin' : 'home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header activeView={activeView} onNavigate={handleNavigate} />

      <main className="flex-1">
        {activeView === 'admin' ? (
          <AdminDashboard
            onCatalogChanged={loadCatalog}
            onExitAdmin={() => handleNavigate('home')}
          />
        ) : (
          <>
            <Hero
              onExploreServices={() => scrollToSection('mobile-care')}
              onBookService={() => scrollToSection('book-service')}
            />
            <ServiceCatalog
              categories={categories}
              services={services}
              loading={catalogLoading}
              onSelectServiceForBooking={handleSelectServiceForBooking}
            />
            <BookingSection
              categories={categories}
              services={services}
              preselectedCategoryId={preselectedCategoryId}
              preselectedServiceId={preselectedServiceId}
            />
            <ReviewsSection />
            <WarrantyAndHelp
              warranty={warranty}
              onBookService={() => scrollToSection('book-service')}
              onOpenAdmin={() => handleNavigate('admin')}
            />
          </>
        )}
      </main>
    </div>
  );
}
