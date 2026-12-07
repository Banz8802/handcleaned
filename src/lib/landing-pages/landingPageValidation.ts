import { SITE_URL } from "@/lib/seo/seoConfig";
import {
  LANDING_PAGE_SECTION_TYPES,
  RESERVED_LANDING_PAGE_SLUGS,
  type LandingPageContent,
  type LandingPageDraft,
  type LandingPageSection,
} from "@/lib/landing-pages/landingPages";

const MAX_SECTIONS = 40;
const MAX_LIST_ITEMS = 30;

function cleanText(value: unknown, field: string, maxLength = 5000): string {
  if (typeof value !== "string") throw new Error(`${field} must be text.`);
  const cleaned = value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (cleaned.length > maxLength) throw new Error(`${field} must be ${maxLength} characters or fewer.`);
  return cleaned;
}

function cleanSlug(value: unknown): string {
  const slug = cleanText(value, "Slug", 80).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Slug must use lowercase letters, numbers, and single hyphens only.");
  }
  if (RESERVED_LANDING_PAGE_SLUGS.has(slug)) {
    throw new Error("That slug is reserved by an existing website or admin route.");
  }
  return slug;
}

function cleanUrl(value: unknown, field: string, allowRelative = false): string {
  const url = cleanText(value, field, 2048);
  if (!url) return "";
  if (url.startsWith("//") || url.includes("\\")) {
    throw new Error(`${field} must not use a protocol-relative URL or backslash.`);
  }
  if (allowRelative && url.startsWith("/")) {
    return url;
  }
  try {
    const parsed = new URL(url, SITE_URL);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    if (!allowRelative && !/^https?:\/\//i.test(url)) throw new Error();
    return parsed.toString();
  } catch {
    throw new Error(`${field} must be a valid HTTP(S) URL${allowRelative ? " or site-relative path" : ""}.`);
  }
}

function asObject(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${field} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function cleanStringList(value: unknown, field: string, limit = 20): string[] {
  if (!Array.isArray(value) || value.length > limit) {
    throw new Error(`${field} must contain no more than ${limit} items.`);
  }
  return [...new Set(value.map((item, index) => cleanText(item, `${field} ${index + 1}`, 200)).filter(Boolean))];
}

function cleanList<T>(
  value: unknown,
  field: string,
  validateItem: (item: Record<string, unknown>, index: number) => T
): T[] {
  if (!Array.isArray(value) || value.length > MAX_LIST_ITEMS) {
    throw new Error(`${field} must contain no more than ${MAX_LIST_ITEMS} items.`);
  }
  return value.map((item, index) => validateItem(asObject(item, `${field} item`), index));
}

function validateSection(value: unknown, index: number): LandingPageSection {
  const item = asObject(value, `Section ${index + 1}`);
  const type = item.type;
  if (typeof type !== "string" || !LANDING_PAGE_SECTION_TYPES.includes(type as LandingPageSection["type"])) {
    throw new Error(`Section ${index + 1} has an unsupported type.`);
  }
  const id = cleanText(item.id, `Section ${index + 1} ID`, 80);
  if (!id) throw new Error(`Section ${index + 1} needs an ID.`);
  const heading = cleanText(item.heading, `Section ${index + 1} heading`, 250);
  switch (type) {
    case "rich_text":
      return { id, type, heading, body: cleanText(item.body, "Section text") };
    case "services":
      if (item.background !== undefined && item.background !== "default" && item.background !== "dark-blue") {
        throw new Error(`Section ${index + 1} has an unsupported background.`);
      }
      return {
        id,
        type,
        heading,
        background: item.background === "dark-blue" ? "dark-blue" : "default",
        items: cleanList(item.items, "Services", (service, serviceIndex) => ({
          title: cleanText(service.title, `Service ${serviceIndex + 1} title`, 200),
          description: cleanText(service.description, `Service ${serviceIndex + 1} description`),
          imageUrl: cleanUrl(service.imageUrl, `Service ${serviceIndex + 1} image`, true),
          imageAlt: cleanText(service.imageAlt, `Service ${serviceIndex + 1} image alt`, 300),
          href: cleanUrl(service.href, `Service ${serviceIndex + 1} link`, true),
        })),
      };
    case "pricing":
      return {
        id,
        type,
        heading,
        introduction: cleanText(item.introduction, "Pricing introduction"),
        items: cleanList(item.items, "Pricing options", (option, optionIndex) => ({
          name: cleanText(option.name, `Pricing option ${optionIndex + 1} name`, 200),
          price: cleanText(option.price, `Pricing option ${optionIndex + 1} price`, 100),
          details: cleanText(option.details, `Pricing option ${optionIndex + 1} details`),
        })),
      };
    case "testimonials":
      return {
        id,
        type,
        heading,
        items: cleanList(item.items, "Testimonials", (testimonial, testimonialIndex) => ({
          quote: cleanText(testimonial.quote, `Testimonial ${testimonialIndex + 1} quote`),
          name: cleanText(testimonial.name, `Testimonial ${testimonialIndex + 1} name`, 200),
          role: cleanText(testimonial.role, `Testimonial ${testimonialIndex + 1} role`, 200),
        })),
      };
    case "faq":
      return {
        id,
        type,
        heading,
        items: cleanList(item.items, "FAQs", (faq, faqIndex) => ({
          question: cleanText(faq.question, `FAQ ${faqIndex + 1} question`, 500),
          answer: cleanText(faq.answer, `FAQ ${faqIndex + 1} answer`),
        })),
      };
    case "locations":
      return {
        id,
        type,
        heading,
        introduction: cleanText(item.introduction, "Locations introduction"),
        locations: cleanStringList(item.locations, "Locations", MAX_LIST_ITEMS),
      };
    case "cta":
      return {
        id,
        type,
        heading,
        body: cleanText(item.body, "Call to action text"),
        buttonText: cleanText(item.buttonText, "Call to action button text", 100),
        buttonUrl: cleanUrl(item.buttonUrl, "Call to action link", true),
      };
    default:
      throw new Error(`Section ${index + 1} has an unsupported type.`);
  }
}

export function validateLandingPageDraft(input: unknown): LandingPageDraft {
  const data = asObject(input, "Landing page");
  const content = asObject(data.content, "Landing page content");
  const hero = asObject(content.hero, "Hero");
  const seo = asObject(content.seo, "SEO settings");
  if (typeof seo.robotsIndex !== "boolean" || typeof seo.robotsFollow !== "boolean") {
    throw new Error("Robots settings must be enabled or disabled.");
  }
  if (!Array.isArray(content.sections) || content.sections.length > MAX_SECTIONS) {
    throw new Error(`A landing page can contain no more than ${MAX_SECTIONS} sections.`);
  }

  let structuredData: Record<string, unknown> | null = null;
  if (seo.structuredData !== null && seo.structuredData !== undefined) {
    structuredData = asObject(seo.structuredData, "Structured data");
    if (JSON.stringify(structuredData).length > 20_000) {
      throw new Error("Structured data must be 20,000 characters or fewer.");
    }
  }

  const sections = content.sections.map(validateSection);
  if (new Set(sections.map((section) => section.id)).size !== sections.length) {
    throw new Error("Section IDs must be unique.");
  }

  const validatedContent: LandingPageContent = {
    title: cleanText(content.title, "Page title", 200),
    category: cleanText(content.category, "Category", 100),
    summary: cleanText(content.summary, "Page summary", 1000),
    hero: {
      eyebrow: cleanText(hero.eyebrow, "Hero eyebrow", 150),
      heading: cleanText(hero.heading, "Hero heading", 300),
      description: cleanText(hero.description, "Hero description", 3000),
      imageUrl: cleanUrl(hero.imageUrl, "Hero image", true),
      imageAlt: cleanText(hero.imageAlt, "Hero image alt text", 300),
      ctaText: cleanText(hero.ctaText, "Hero CTA text", 100),
      ctaUrl: cleanUrl(hero.ctaUrl, "Hero CTA URL", true),
    },
    seo: {
      title: cleanText(seo.title, "SEO title", 160),
      description: cleanText(seo.description, "Meta description", 500),
      focusKeywords: cleanStringList(seo.focusKeywords, "Focus keywords"),
      canonicalUrl: cleanUrl(seo.canonicalUrl, "Canonical URL"),
      robotsIndex: seo.robotsIndex,
      robotsFollow: seo.robotsFollow,
      openGraphTitle: cleanText(seo.openGraphTitle, "Open Graph title", 160),
      openGraphDescription: cleanText(seo.openGraphDescription, "Open Graph description", 500),
      openGraphImage: cleanUrl(seo.openGraphImage, "Open Graph image", true),
      structuredData,
    },
    sections,
  };

  return { slug: cleanSlug(data.slug), content: validatedContent };
}
