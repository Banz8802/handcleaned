import { seoPages, SITE_URL, type PageKey } from "@/lib/seo/seoConfig";

export interface HeadingSlot {
  id: string;
  label: string;
  defaultText: string;
}

export interface SeoPageDefinition {
  slug: PageKey;
  name: string;
  path: string;
  h1: string;
  h2: HeadingSlot[];
}

export interface PageSeoContent {
  seo_title: string;
  meta_description: string;
  focus_keywords: string[];
  h1_heading: string;
  h2_headings: Record<string, string>;
  canonical_url: string;
  robots_index: boolean;
  robots_follow: boolean;
  og_title: string;
  og_description: string;
  og_image: string;
}

export interface PageSeoRecord extends PageSeoContent {
  page_slug: string;
  page_name: string;
  page_url: string;
  is_published: boolean;
  updated_at: string;
  published_data: PageSeoContent | null;
}

export const SEO_PAGES: SeoPageDefinition[] = [
  {
    slug: "home",
    name: "Home",
    path: "/",
    h1: "Home Cleaning\nServices and Airbnb",
    h2: [
      { id: "about-heading", label: "About section", defaultText: "House Cleaning" },
      { id: "services-heading", label: "Services", defaultText: "Professional Cleaning\nServices" },
      { id: "booking-heading", label: "Booking section", defaultText: "Book a Cleaning Service" },
      { id: "specialized-heading", label: "Why choose us", defaultText: "Why Choose Us?" },
      { id: "testimonial-heading", label: "Testimonials", defaultText: "We are Very Happy for\nClient’s Reviews." },
      { id: "cta-heading", label: "Call to action", defaultText: "Ready for a Spotless Home or Airbnb?\nBook in under 60 seconds." },
      { id: "location-heading", label: "Location", defaultText: "Sydney, Australia" },
    ],
  },
  {
    slug: "residentialCleaning",
    name: "Residential Cleaning",
    path: "/residential-cleaning",
    h1: "Residential Cleaning\nPricing & Services",
    h2: [
      { id: "residential-pricing-heading", label: "Pricing", defaultText: "Residential Cleaning Options" },
      { id: "residential-details-heading", label: "Service details", defaultText: "Why Sydney Families Trust Hand Cleaned" },
      { id: "residential-matrix-heading", label: "Rate schedule", defaultText: "Residential Cleaning Rate Schedule" },
      { id: "testimonial-heading", label: "Testimonials", defaultText: "We are Very Happy for Client’s Reviews." },
      { id: "services-heading", label: "Services", defaultText: "Professional Cleaning\nServices" },
      { id: "cta-heading", label: "Call to action", defaultText: "Ready for a Spotless, Refreshing Home?\nBook your residential clean in under 60 seconds." },
      { id: "location-heading", label: "Location", defaultText: "Sydney, Australia" },
    ],
  },
  {
    slug: "airbnbCleaning",
    name: "Airbnb Cleaning",
    path: "/airbnb-cleaning",
    h1: "Airbnb Cleaning\nPricing & Services",
    h2: [
      { id: "airbnb-pricing-heading", label: "Pricing", defaultText: "Airbnb Cleaning Pricing Options" },
      { id: "service-details-heading", label: "Service details", defaultText: "What You Get With Hand Cleaned Airbnb Services" },
      { id: "pricing-matrix-heading", label: "Rate schedule", defaultText: "Complete Airbnb Pricing & Storey Schedule" },
      { id: "testimonial-heading", label: "Testimonials", defaultText: "We are Very Happy for\nClient’s Reviews." },
      { id: "services-heading", label: "Services", defaultText: "Professional Cleaning\nServices" },
      { id: "cta-heading", label: "Call to action", defaultText: "Ready for Guest-Ready 5-Star Reviews?\nBook your Airbnb turnover in under 60 seconds." },
      { id: "location-heading", label: "Location", defaultText: "Sydney, Australia" },
    ],
  },
  {
    slug: "commercialCleaning",
    name: "Commercial Cleaning",
    path: "/commercial-cleaning",
    h1: "Commercial Cleaning\nPricing & Services",
    h2: [
      { id: "commercial-pricing-heading", label: "Pricing", defaultText: "Commercial & Office Cleaning Pricing" },
      { id: "linen-hire-heading", label: "Linen hire", defaultText: "Airbnb Linen Hire Services" },
      { id: "extra-services-heading", label: "Extra services", defaultText: "Extra Services — Optional Additional Charge" },
      { id: "commercial-details-heading", label: "Service details", defaultText: "Why Sydney Businesses Trust Hand Cleaned" },
      { id: "testimonial-heading", label: "Testimonials", defaultText: "We are Very Happy for\nClient’s Reviews." },
      { id: "services-heading", label: "Services", defaultText: "Professional Cleaning\nServices" },
      { id: "cta-heading", label: "Call to action", defaultText: "Ready for a Spotless Office or Commercial Property?\nBook your commercial cleaning team in under 60 seconds." },
      { id: "location-heading", label: "Location", defaultText: "Sydney, Australia" },
    ],
  },
  {
    slug: "linenHire",
    name: "Linen Hire",
    path: "/linen-hire",
    h1: "Airbnb Linen Hire Services",
    h2: [
      { id: "commercial-details-heading", label: "Service details", defaultText: "Why Sydney Businesses Trust Hand Cleaned" },
      { id: "testimonial-heading", label: "Testimonials", defaultText: "We are Very Happy for\nClient’s Reviews." },
      { id: "services-heading", label: "Services", defaultText: "Professional Cleaning\nServices" },
      { id: "cta-heading", label: "Call to action", defaultText: "Ready for Hotel-Quality Linen Supply?\nOrder your linen hire packages in under 60 seconds." },
      { id: "location-heading", label: "Location", defaultText: "Sydney, Australia" },
    ],
  },
  {
    slug: "booking",
    name: "Booking",
    path: "/booking",
    h1: "Book Your Cleaning Service in Minutes",
    h2: [
      { id: "booking-step1", label: "Step 1 · Service", defaultText: "Select Cleaning Service" },
      { id: "booking-step2", label: "Step 2 · Package", defaultText: "Choose Cleaning Package" },
      { id: "booking-step3", label: "Step 3 · Property", defaultText: "Property Details" },
      { id: "booking-step4", label: "Step 4 · Schedule", defaultText: "Select Date & Time" },
      { id: "booking-step5", label: "Step 5 · Customer", defaultText: "Customer Information & Payment" },
      { id: "testimonial-heading", label: "Testimonials", defaultText: "We are Very Happy for\nClient’s Reviews." },
    ],
  },
  {
    slug: "aboutUs",
    name: "About Us",
    path: "/about-us",
    h1: "Professional Cleaning.\nThoughtful Service.\nExceptional Results.",
    h2: [
      { id: "about-intro-heading", label: "Introduction", defaultText: "Care, Professionalism & Attention to Detail" },
      { id: "service-approach-heading", label: "Our approach", defaultText: "Tailored Cleaning Solutions for Every Need" },
      { id: "commitment-heading", label: "Our commitment", defaultText: "Our Commitment" },
      { id: "mission-heading", label: "Our mission", defaultText: "Our Mission" },
      { id: "cta-heading", label: "Call to action", defaultText: "At Hand Cleaned, you are in good hands." },
    ],
  },
  {
    slug: "termsOfService",
    name: "Terms of Service",
    path: "/terms-of-service",
    h1: "Terms of Service",
    h2: [
      { id: "terms-services", label: "Our Services", defaultText: "Our Services" },
      { id: "terms-bookings", label: "Bookings", defaultText: "Bookings" },
      { id: "terms-payment", label: "Pricing and Payment", defaultText: "Pricing and Payment" },
      { id: "terms-cancel", label: "Cancellations and Rescheduling", defaultText: "Cancellations and Rescheduling" },
      { id: "terms-access", label: "Access to the Property", defaultText: "Access to the Property" },
      { id: "terms-responsibilities", label: "Customer Responsibilities", defaultText: "Customer Responsibilities" },
      { id: "terms-valuables", label: "Valuables and Fragile Items", defaultText: "Valuables and Fragile Items" },
      { id: "terms-results", label: "Cleaning Results", defaultText: "Cleaning Results" },
      { id: "terms-damage", label: "Damage or Complaints", defaultText: "Damage or Complaints" },
      { id: "terms-prohibited", label: "Prohibited Activities", defaultText: "Prohibited Activities" },
      { id: "terms-content", label: "Website Content", defaultText: "Website Content" },
      { id: "terms-links", label: "Third-Party Links", defaultText: "Third-Party Links" },
      { id: "terms-privacy", label: "Privacy", defaultText: "Privacy" },
      { id: "terms-changes", label: "Changes to These Terms", defaultText: "Changes to These Terms" },
      { id: "terms-liability", label: "Limitation of Liability", defaultText: "Limitation of Liability" },
      { id: "terms-law", label: "Governing Law", defaultText: "Governing Law" },
      { id: "terms-contact", label: "Contact Us", defaultText: "Contact Us" },
    ],
  },
];

export function getSeoPage(slug: string): SeoPageDefinition | undefined {
  return SEO_PAGES.find((page) => page.slug === slug);
}

export function getSeoDefaults(page: SeoPageDefinition): PageSeoContent {
  const metadata = seoPages[page.slug];
  const fullUrl = new URL(metadata.canonical, SITE_URL).toString();
  const image = metadata.ogImage
    ? new URL(metadata.ogImage, SITE_URL).toString()
    : new URL("/images/cleaners.webp", SITE_URL).toString();

  return {
    seo_title: metadata.title,
    meta_description: metadata.description,
    focus_keywords: metadata.keywords,
    h1_heading: page.h1,
    h2_headings: Object.fromEntries(page.h2.map((heading) => [heading.id, heading.defaultText])),
    canonical_url: fullUrl,
    robots_index: !metadata.noIndex,
    robots_follow: !metadata.noIndex,
    og_title: metadata.title,
    og_description: metadata.description,
    og_image: image,
  };
}
