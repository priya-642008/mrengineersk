import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
  Smartphone,
  Wrench,
  X,
} from 'lucide-react';
import { ResilientImage, resolveServiceImage } from '../lib/images';
import type { ServiceCategory, ServiceDivision, ServiceItem } from '../types/domain';

interface ServiceCatalogProps {
  categories: ServiceCategory[];
  services: ServiceItem[];
  loading: boolean;
  onSelectServiceForBooking: (categoryId: string, serviceId: string) => void;
}

export function ServiceCatalog({
  categories,
  services,
  loading,
  onSelectServiceForBooking,
}: ServiceCatalogProps) {
  const [mobileCategoryFilter, setMobileCategoryFilter] = useState<string>('all');
  const [homeCategoryFilter, setHomeCategoryFilter] = useState<string>('all');
  const [selectedService, setSelectedService] = useState<{
    service: ServiceItem;
    category: ServiceCategory;
  } | null>(null);

  const mobileCategories = useMemo(
    () => categories.filter((c) => c.division === 'mobile_care'),
    [categories]
  );
  const homeCategories = useMemo(
    () => categories.filter((c) => c.division === 'home_care'),
    [categories]
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, ServiceCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const renderDivisionSection = (opts: {
    id: string;
    division: ServiceDivision;
    title: string;
    subtitle: string;
    divisionCategories: ServiceCategory[];
    activeFilter: string;
    setActiveFilter: (val: string) => void;
    bgClass: string;
  }) => {
    const divCatIds = new Set(opts.divisionCategories.map((c) => c.id));
    const filteredServices = services.filter((s) => {
      if (!divCatIds.has(s.category_id)) return false;
      if (opts.activeFilter === 'all') return true;
      return s.category_id === opts.activeFilter;
    });

    return (
      <section id={opts.id} className={`${opts.bgClass} py-14 sm:py-16 border-b border-slate-200`}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-orange-600 mb-2">
                {opts.division === 'mobile_care' ? (
                  <Smartphone className="w-4 h-4" />
                ) : (
                  <Wrench className="w-4 h-4" />
                )}
                <span>
                  {opts.division === 'mobile_care'
                    ? 'Division 01 · Smartphone & Tablet Doorstep Repair'
                    : 'Division 02 · Electrical, AC, Plumbing & Appliances'}
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B1F3A]">
                {opts.title}
              </h2>
              <p className="text-slate-600 text-base mt-2 max-w-2xl">{opts.subtitle}</p>
            </div>

            {/* Interactive Category Filter Tabs */}
            <div
              role="tablist"
              aria-label={`${opts.title} categories`}
              className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={opts.activeFilter === 'all'}
                onClick={() => opts.setActiveFilter('all')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  opts.activeFilter === 'all'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'text-slate-700 hover:text-[#0B1F3A]'
                }`}
              >
                All Categories
              </button>
              {opts.divisionCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={opts.activeFilter === cat.id}
                  onClick={() => opts.setActiveFilter(cat.id)}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    opts.activeFilter === cat.id
                      ? 'bg-[#0B1F3A] text-white'
                      : 'text-slate-700 hover:text-[#0B1F3A]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-80 rounded-xl border border-slate-200 bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : filteredServices.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
              <p className="text-slate-600 text-sm">
                No active services are currently listed in this category.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredServices.map((service) => {
                const cat = categoryById.get(service.category_id);
                const imgSrc = resolveServiceImage(service.image_key);
                return (
                  <article
                    key={service.id}
                    className="group bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col transition-colors hover:border-slate-300"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100 border-b border-slate-200">
                      <ResilientImage
                        src={imgSrc}
                        alt={service.name}
                        division={opts.division}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    </div>

                    <div className="p-5 flex-1 flex flex-col">
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                        <span className="font-medium text-orange-600">
                          {cat?.name || 'Service'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Service Warranty Guaranteed</span>
                      </div>

                      <h3 className="font-display text-lg font-bold text-[#0B1F3A] mb-2">
                        {service.name}
                      </h3>

                      <p className="text-sm text-slate-600 leading-relaxed mb-4">
                        {service.short_description}
                      </p>

                      {service.includes.length > 0 && (
                        <ul className="space-y-1.5 mb-5 text-xs text-slate-700">
                          {service.includes.slice(0, 3).map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#0B1F3A] shrink-0 mt-0.5" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (cat) setSelectedService({ service, category: cat });
                          }}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-[#0B1F3A] hover:text-orange-600 transition-colors cursor-pointer py-1.5"
                        >
                          View Details &amp; Warranty
                          <ChevronRight className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onSelectServiceForBooking(service.category_id, service.id)
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Select Service
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  };

  return (
    <>
      {renderDivisionSection({
        id: 'mobile-care',
        division: 'mobile_care',
        title: 'Mobile Care Services',
        subtitle:
          'Browse mobile repair categories and open any service card to review included diagnostic checks and applicable service warranty terms.',
        divisionCategories: mobileCategories,
        activeFilter: mobileCategoryFilter,
        setActiveFilter: setMobileCategoryFilter,
        bgClass: 'bg-slate-50',
      })}

      {renderDivisionSection({
        id: 'home-care',
        division: 'home_care',
        title: 'Home Care Services',
        subtitle:
          'Certified Tiruppur technicians for electrical panels, AC servicing, plumbing repairs, and essential household appliances—Cash on Delivery only.',
        divisionCategories: homeCategories,
        activeFilter: homeCategoryFilter,
        setActiveFilter: setHomeCategoryFilter,
        bgClass: 'bg-white',
      })}

      {/* Individual Service Detail & Pre-Booking Warranty Modal */}
      {selectedService && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-detail-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-orange-600">
                  {selectedService.category.division === 'mobile_care'
                    ? 'Mobile Care'
                    : 'Home Care'}{' '}
                  · {selectedService.category.name}
                </p>
                <h3
                  id="service-detail-title"
                  className="font-display text-xl font-bold text-[#0B1F3A]"
                >
                  {selectedService.service.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                aria-label="Close service details"
                className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <p className="text-slate-700 text-base leading-relaxed">
                {selectedService.service.short_description}
              </p>

              <div>
                <h4 className="font-display text-sm font-bold text-[#0B1F3A] mb-3">
                  What This Service Includes
                </h4>
                <ul className="space-y-2">
                  {selectedService.service.includes.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-sm text-slate-700"
                    >
                      <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#0B1F3A] font-display font-bold text-sm">
                  <ShieldCheck className="w-5 h-5 text-orange-600" />
                  <span>Service Warranty Guaranteed — Applicable Terms</span>
                </div>
                <dl className="grid grid-cols-1 gap-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">
                      Warranty Duration
                    </dt>
                    <dd className="text-[#0B1F3A] font-medium mt-0.5">
                      {selectedService.service.warranty_duration}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">
                      Coverage
                    </dt>
                    <dd className="text-slate-700 mt-0.5">
                      {selectedService.service.warranty_coverage}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">
                      Conditions &amp; Exclusions
                    </dt>
                    <dd className="text-slate-700 mt-0.5">
                      {selectedService.service.warranty_conditions}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <p className="text-xs text-slate-500">
                  Payment Mode: <strong className="text-[#0B1F3A]">Cash on Delivery (COD) only</strong>
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedService(null)}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const catId = selectedService.service.category_id;
                      const svcId = selectedService.service.id;
                      setSelectedService(null);
                      onSelectServiceForBooking(catId, svcId);
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                  >
                    Select &amp; Book This Service
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
