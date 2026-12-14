import { useState } from 'react';
import { Smartphone, Wrench } from 'lucide-react';

export const BRAND_IMAGES = {
  hero: '/src/assets/images/hero_mr_engineer_1797258199952.jpg',
  mobile_display: '/src/assets/images/service_mobile_display_1797258200675.jpg',
  mobile_battery: '/src/assets/images/service_mobile_battery_1797258199816.jpg',
  home_electrical: '/src/assets/images/service_home_electrical_1797258202131.jpg',
  home_appliance: '/src/assets/images/service_home_appliance_1797258202590.jpg',
  workshop: '/src/assets/images/about_tiruppur_workshop_1797258203860.jpg',
} as const;

export function resolveServiceImage(imageKey: string | null | undefined): string | null {
  switch (imageKey) {
    case 'mobile_display':
      return BRAND_IMAGES.mobile_display;
    case 'mobile_battery':
      return BRAND_IMAGES.mobile_battery;
    case 'home_electrical':
      return BRAND_IMAGES.home_electrical;
    case 'home_appliance':
      return BRAND_IMAGES.home_appliance;
    default:
      return null;
  }
}

interface ResilientImageProps {
  src: string | null;
  alt: string;
  division?: 'mobile_care' | 'home_care';
  className?: string;
}

export function ResilientImage({
  src,
  alt,
  division = 'mobile_care',
  className = '',
}: ResilientImageProps) {
  const [errored, setErrored] = useState(false);

  if (!src || errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1F3A] to-[#163560] text-white p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        {division === 'mobile_care' ? (
          <Smartphone className="h-9 w-9 text-orange-400 mb-2" strokeWidth={1.75} />
        ) : (
          <Wrench className="h-9 w-9 text-orange-400 mb-2" strokeWidth={1.75} />
        )}
        <span className="text-xs font-medium text-slate-200 text-center max-w-[18ch]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setErrored(true)}
      className={className}
    />
  );
}
