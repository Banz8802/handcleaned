import type { Metadata } from 'next';

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://handcleaned.com.au';
export const SITE_NAME = 'Hand Cleaned';
export const SITE_LOCALE = 'en_AU';

export interface PageMetadataConfig {
  title: string;
  description: string;
  keywords: string[];
  canonical: string;
  ogImage?: string;
  type?: 'website' | 'article';
  noIndex?: boolean;
}

export const defaultSeoConfig = {
  siteName: SITE_NAME,
  siteUrl: SITE_URL,
  locale: SITE_LOCALE,
  defaultKeywords: [
    'cleaning services Sydney',
    'professional cleaners Sydney',
    'house cleaning Sydney',
    'airbnb cleaning Sydney',
    'commercial cleaning Sydney',
    'domestic cleaning Sydney',
    'linen hire Sydney',
    'end of lease cleaning Sydney',
    'Hand Cleaned Sydney',
  ],
  defaultOgImage: '/images/cleaners.webp',
  authors: [{ name: 'Hand Cleaned', url: SITE_URL }],
  creator: 'Hand Cleaned',
  publisher: 'Hand Cleaned',
};

export const seoPages: Record<string, PageMetadataConfig> = {
  home: {
    title: 'Hand Cleaned | Professional Home, Airbnb & Commercial Cleaning Sydney',
    description:
      'Sydney’s trusted professional cleaning specialists. Expert home cleaning, 5-star Airbnb turnover, commercial workspace sanitization, and premium hotel-grade linen hire.',
    keywords: [
      'cleaning services Sydney',
      'professional cleaners Sydney',
      'house cleaning Sydney',
      'airbnb cleaning Sydney',
      'commercial cleaning Sydney',
      'residential cleaners Sydney',
      'deep cleaning Sydney',
      'airbnb turnover Sydney',
      'domestic cleaner Sydney',
      'reliable cleaners NSW',
    ],
    canonical: '/',
    ogImage: '/images/cleaners.webp',
  },
  residentialCleaning: {
    title: 'Residential Cleaning Services & Transparent Hourly Rates Sydney | Hand Cleaned',
    description:
      'Flexible regular home cleaning ($60/hr per cleaner) and deep home cleaning ($68/hr per cleaner) in Sydney. Calculate custom cleaner team sizes with transparent hourly rates.',
    keywords: [
      'residential cleaning Sydney',
      'house cleaning Sydney',
      'home cleaning services Sydney',
      'regular house cleaning Sydney',
      'deep house cleaning Sydney',
      'hourly rate cleaners Sydney',
      'domestic cleaners Sydney',
      'spring cleaning Sydney',
      'move out cleaning Sydney',
    ],
    canonical: '/residential-cleaning',
    ogImage: '/images/residential-cleaning-bg-hero.webp',
  },
  airbnbCleaning: {
    title: 'Airbnb Turnover Cleaning & Midstay Refresh Sydney | Hand Cleaned',
    description:
      '5-star Airbnb departure turnover, midstay refresh, and deep cleaning services across Sydney. Fast turnarounds, hotel-quality linen setups, and transparent property sizing quotes.',
    keywords: [
      'airbnb cleaning Sydney',
      'short term rental cleaning Sydney',
      'turnover cleaning Sydney',
      'airbnb turnover service',
      'holiday rental cleaning Sydney',
      'airbnb cleaners Sydney',
      'midstay cleaning Sydney',
      'guest ready turnover Sydney',
      'strata turnover cleaning',
    ],
    canonical: '/airbnb-cleaning',
    ogImage: '/images/airbnb-cleaning.webp',
  },
  commercialCleaning: {
    title: 'Commercial Office Cleaning & Workspace Sanitization Sydney | Hand Cleaned',
    description:
      'Professional commercial cleaning ($68/hr per cleaner excl. GST), workspace sanitization, and custom extra facility services across Sydney. Fully insured and reliable.',
    keywords: [
      'commercial cleaning Sydney',
      'office cleaning Sydney',
      'workplace sanitization Sydney',
      'office cleaners Sydney',
      'commercial contract cleaners',
      'corporate cleaning services NSW',
      'strata office cleaning',
      'business cleaning Sydney',
    ],
    canonical: '/commercial-cleaning',
    ogImage: '/images/commercial-cleaning-hero.webp',
  },
  linenHire: {
    title: 'Airbnb Linen Hire Packages & Hotel Quality Supply Sydney | Hand Cleaned',
    description:
      'Premium hotel-grade Airbnb linen kit packages in Sydney. King Linen Kit ($36.00), Single Linen Kit ($30.00), and Pool Towel ($4.20) incl. GST with convenient 7-day rental.',
    keywords: [
      'linen hire Sydney',
      'airbnb linen hire Sydney',
      'hotel quality linen rental Sydney',
      'short stay linen supply',
      'bed linen hire Sydney',
      'towel hire Sydney',
      'airbnb turnover linen kit',
      'linen hire packages',
    ],
    canonical: '/linen-hire',
    ogImage: '/images/Linen Hire.webp',
  },
  booking: {
    title: 'Book Cleaning Online | Instant Quotes & Booking Sydney | Hand Cleaned',
    description:
      'Book Airbnb turnover, deep cleaning, or regular residential cleaning online in minutes. Instant pricing calculator, real-time schedule selection, and secure checkout.',
    keywords: [
      'book cleaner online Sydney',
      'cleaning quote Sydney',
      'instant cleaning quote Sydney',
      'online cleaning booking',
      'hire cleaners online',
      'book airbnb clean Sydney',
    ],
    canonical: '/booking',
    ogImage: '/images/cleaners.webp',
  },
  aboutUs: {
    title: 'About Us | Professional Cleaning Specialists Sydney | Hand Cleaned',
    description:
      'Discover Hand Cleaned: dedicated cleaning professionals committed to quality, care, trust, comfort, and spotless results across Sydney homes, offices, and rentals.',
    keywords: [
      'about Hand Cleaned',
      'cleaning company Sydney',
      'professional cleaners team Sydney',
      'trusted cleaners NSW',
      'detail oriented cleaning Sydney',
    ],
    canonical: '/about-us',
    ogImage: '/images/cleaners.webp',
  },
  termsOfService: {
    title: 'Terms of Service | Hand Cleaned Cleaning Services Sydney',
    description:
      'Read the Terms of Service for Hand Cleaned cleaning services in Sydney and NSW, outlining booking, payment, cancellation, and property access policies.',
    keywords: [
      'Hand Cleaned terms of service',
      'cleaning terms and conditions Sydney',
      'cleaning service policies NSW',
      'cancellation policy cleaning Sydney',
    ],
    canonical: '/terms-of-service',
    ogImage: '/images/hand-cleaning-logo.png',
  },
};

export type PageKey = keyof typeof seoPages;

/**
 * Builds standard, search-engine-optimized Next.js Metadata for any page.
 * Allows easy per-page keyword/description modifications and overrides.
 */
export function buildPageMetadata(
  pageKey: PageKey,
  customOverrides?: Partial<PageMetadataConfig>
): Metadata {
  const page = { ...seoPages[pageKey], ...customOverrides };
  const fullUrl = `${SITE_URL}${page.canonical === '/' ? '' : page.canonical}`;
  const ogImageUrl = page.ogImage ? `${SITE_URL}${page.ogImage}` : `${SITE_URL}${defaultSeoConfig.defaultOgImage}`;

  return {
    title: page.title,
    description: page.description,
    keywords: page.keywords,
    alternates: {
      canonical: fullUrl,
    },
    openGraph: {
      title: page.title,
      description: page.description,
      url: fullUrl,
      siteName: defaultSeoConfig.siteName,
      locale: defaultSeoConfig.locale,
      type: page.type || 'website',
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: page.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: page.title,
      description: page.description,
      images: [ogImageUrl],
    },
    robots: page.noIndex
      ? {
          index: false,
          follow: false,
        }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-video-preview': -1,
            'max-image-preview': 'large',
            'max-snippet': -1,
          },
        },
  };
}

