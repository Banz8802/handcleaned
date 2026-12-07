import type { SeoStatus } from "@/lib/seo/seoAudit";

export interface LandingPageHero {
  eyebrow: string;
  heading: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  ctaText: string;
  ctaUrl: string;
}

export interface LandingPageSeo {
  title: string;
  description: string;
  focusKeywords: string[];
  canonicalUrl: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
  openGraphTitle: string;
  openGraphDescription: string;
  openGraphImage: string;
  structuredData: Record<string, unknown> | null;
}

interface SectionBase {
  id: string;
  heading: string;
}

export interface RichTextSection extends SectionBase {
  type: "rich_text";
  body: string;
}

export interface ServiceListingSection extends SectionBase {
  type: "services";
  background?: "default" | "dark-blue";
  items: Array<{ title: string; description: string; imageUrl: string; imageAlt: string; href: string }>;
}

export interface PricingSection extends SectionBase {
  type: "pricing";
  introduction: string;
  items: Array<{ name: string; price: string; details: string }>;
}

export interface TestimonialsSection extends SectionBase {
  type: "testimonials";
  items: Array<{ quote: string; name: string; role: string }>;
}

export interface FaqSection extends SectionBase {
  type: "faq";
  items: Array<{ question: string; answer: string }>;
}

export interface LocationsSection extends SectionBase {
  type: "locations";
  introduction: string;
  locations: string[];
}

export interface CtaSection extends SectionBase {
  type: "cta";
  body: string;
  buttonText: string;
  buttonUrl: string;
}

export type LandingPageSection =
  | RichTextSection
  | ServiceListingSection
  | PricingSection
  | TestimonialsSection
  | FaqSection
  | LocationsSection
  | CtaSection;

export interface LandingPageContent {
  title: string;
  category: string;
  summary: string;
  hero: LandingPageHero;
  seo: LandingPageSeo;
  sections: LandingPageSection[];
}

export interface LandingPageDraft {
  slug: string;
  content: LandingPageContent;
}

export interface LandingPageRecord {
  id: string;
  slug: string;
  draft_data: LandingPageDraft;
  published_slug: string | null;
  published_data: LandingPageDraft | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

export interface LandingPageAudit {
  status: SeoStatus;
  missingFields: string[];
  recommendations: string[];
}

export const LANDING_PAGE_SECTION_TYPES: LandingPageSection["type"][] = [
  "rich_text",
  "services",
  "pricing",
  "testimonials",
  "faq",
  "locations",
  "cta",
];

export const RESERVED_LANDING_PAGE_SLUGS = new Set([
  "about-us",
  "account",
  "admin",
  "airbnb-cleaning",
  "api",
  "booking",
  "bookings",
  "commercial-cleaning",
  "content",
  "dashboard",
  "favicon.ico",
  "linen-hire",
  "login",
  "logout",
  "landing-pages",
  "pricing",
  "pricelist",
  "reports",
  "reset-password",
  "residential-cleaning",
  "robots.txt",
  "seo",
  "sitemap.xml",
  "terms-of-service",
  "transactions",
  "_next",
]);

export function createEmptyLandingPage(slug = ""): LandingPageDraft {
  return {
    slug,
    content: {
      title: "",
      category: "",
      summary: "",
      hero: {
        eyebrow: "",
        heading: "",
        description: "",
        imageUrl: "",
        imageAlt: "",
        ctaText: "",
        ctaUrl: "",
      },
      seo: {
        title: "",
        description: "",
        focusKeywords: [],
        canonicalUrl: "",
        robotsIndex: true,
        robotsFollow: true,
        openGraphTitle: "",
        openGraphDescription: "",
        openGraphImage: "",
        structuredData: null,
      },
      sections: [],
    },
  };
}

export function createEmptySection(type: LandingPageSection["type"], id: string): LandingPageSection {
  const base = { id, heading: "" };
  switch (type) {
    case "rich_text":
      return { ...base, type, body: "" };
    case "services":
      return { ...base, type, items: [] };
    case "pricing":
      return { ...base, type, introduction: "", items: [] };
    case "testimonials":
      return { ...base, type, items: [] };
    case "faq":
      return { ...base, type, items: [] };
    case "locations":
      return { ...base, type, introduction: "", locations: [] };
    case "cta":
      return { ...base, type, body: "", buttonText: "", buttonUrl: "" };
  }
}

export function auditLandingPage(draft: LandingPageDraft): LandingPageAudit {
  const missingFields: string[] = [];
  const recommendations: string[] = [];
  const { content } = draft;

  if (!content.seo.title.trim()) missingFields.push("SEO title is required.");
  else if (content.seo.title.trim().length < 30 || content.seo.title.trim().length > 60) {
    recommendations.push("SEO title should usually be between 30 and 60 characters.");
  }
  if (!content.seo.description.trim()) missingFields.push("Meta description is required.");
  else if (content.seo.description.trim().length < 70 || content.seo.description.trim().length > 160) {
    recommendations.push("Meta description should usually be between 70 and 160 characters.");
  }
  if (!content.hero.heading.trim()) missingFields.push("Hero H1 heading is required.");
  if (!content.seo.focusKeywords.some((keyword) => keyword.trim())) {
    missingFields.push("At least one focus keyword is recommended.");
  }
  if (!content.seo.canonicalUrl.trim()) recommendations.push("Add a canonical URL.");
  if (!content.seo.openGraphImage.trim() && !content.hero.imageUrl.trim()) {
    recommendations.push("Add a social sharing image.");
  }
  if (content.hero.imageUrl.trim() && !content.hero.imageAlt.trim()) {
    recommendations.push("Add alternative text for the hero image.");
  }

  const h2Sections = content.sections.filter((section) => section.heading.trim());
  if (!h2Sections.length) recommendations.push("Add at least one H2 section heading.");
  content.sections.forEach((section, index) => {
    if (!section.heading.trim()) {
      recommendations.push(`Add an H2 heading to section ${index + 1}.`);
    }
  });
  const isInternalLink = (url: string) => url.startsWith("/") && !url.startsWith("//");
  const hasInternalLink = isInternalLink(content.hero.ctaUrl) ||
    content.sections.some((section) =>
      section.type === "cta" && isInternalLink(section.buttonUrl) ||
      section.type === "services" && section.items.some((service) => isInternalLink(service.href))
    );
  if (!hasInternalLink) recommendations.push("Add an internal link to a relevant website page.");
  for (const section of content.sections) {
    if (section.type === "services") {
      for (const service of section.items) {
        if (service.imageUrl.trim() && !service.imageAlt.trim()) {
          recommendations.push(`Add alternative text for the "${service.title || "service"}" image.`);
        }
      }
    }
  }

  const hasCallToAction = Boolean(content.hero.ctaText.trim() && content.hero.ctaUrl.trim()) ||
    content.sections.some((section) =>
      section.type === "cta" && Boolean(section.buttonText.trim() && section.buttonUrl.trim()) ||
      section.type === "services" && section.items.some((service) => Boolean(service.title.trim() && service.href.trim()))
    );
  if (!hasCallToAction) {
    recommendations.push("Add a clear call to action or service link.");
  }

  return {
    status: missingFields.length
      ? "Missing"
      : recommendations.length
        ? "Needs Improvement"
        : "Complete",
    missingFields,
    recommendations,
  };
}

export function getLandingPagePublicationStatus(record: LandingPageRecord): string {
  if (!record.published_data) return "Draft";
  return JSON.stringify(record.draft_data) === JSON.stringify(record.published_data) &&
    record.slug === record.published_slug
    ? "Published"
    : "Draft Changes";
}
