import { SITE_URL } from '@/lib/seo/seoConfig';

export default function JsonLd() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CleaningService',
    '@id': `${SITE_URL}/#cleaning-service`,
    name: 'Hand Cleaned',
    legalName: 'Mayra Bedoya Quintero',
    taxID: '51164078848',
    url: SITE_URL,
    logo: `${SITE_URL}/images/hand-cleaning-logo.png`,
    image: `${SITE_URL}/images/cleaners.webp`,
    description:
      'Professional home, Airbnb turnover, and commercial cleaning services across Sydney and NSW, Australia.',
    telephone: '+61406898997',
    email: 'contact@handcleaned.com.au',
    priceRange: '$$',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '3 Sunbeam Street',
      addressLocality: 'Campsie',
      addressRegion: 'NSW',
      postalCode: '2194',
      addressCountry: 'AU',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: -33.9118,
      longitude: 151.1039,
    },
    areaServed: [
      {
        '@type': 'City',
        name: 'Sydney',
      },
      {
        '@type': 'AdministrativeArea',
        name: 'New South Wales',
      },
    ],
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '08:00',
        closes: '18:00',
      },
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Saturday'],
        opens: '09:00',
        closes: '17:00',
      },
    ],
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Cleaning and Linen Hire Services',
      itemListElement: [
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Airbnb Cleaning & Turnover Service',
            description: 'Departure turnover, midstay refreshes, and deep cleaning for short-term rentals.',
            url: `${SITE_URL}/airbnb-cleaning`,
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Residential House Cleaning',
            description: 'Regular and deep home cleaning with transparent hourly pricing per cleaner.',
            url: `${SITE_URL}/residential-cleaning`,
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Commercial Office Cleaning',
            description: 'Commercial facility sanitization, corporate workspace care, and office cleaning.',
            url: `${SITE_URL}/commercial-cleaning`,
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Airbnb Linen Hire Packages',
            description: 'Hotel-quality King and Single linen kit packs with 7-day hire.',
            url: `${SITE_URL}/linen-hire`,
          },
        },
      ],
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(schema).replace(/</g, '\\u003c'),
      }}
    />
  );
}

