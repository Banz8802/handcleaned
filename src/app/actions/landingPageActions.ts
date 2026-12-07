"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getAdminSession } from "@/services/adminAuthService";
import {
  deleteLandingPageRecord,
  duplicateLandingPageRecord,
  getAdminLandingPageRecord,
  saveLandingPageRecord,
  unpublishLandingPageRecord,
} from "@/services/landingPageService";
import { validateLandingPageDraft } from "@/lib/landing-pages/landingPageValidation";

export interface LandingPageActionResponse {
  success: boolean;
  error?: string;
  id?: string;
  updatedAt?: string;
  slug?: string;
}

async function getAuthenticatedAdmin() {
  const session = await getAdminSession();
  if (!session.authenticated || !session.user) return null;
  return session.user;
}

function isValidVersion(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isValidUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function revalidateAdminLandingPages() {
  revalidatePath("/admin/landing-pages");
}

export async function saveLandingPageAction(
  input: unknown,
  expectedUpdatedAt: string | null,
  publish: boolean,
  id?: string
): Promise<LandingPageActionResponse> {
  const user = await getAuthenticatedAdmin();
  if (!user) return { success: false, error: "Unauthorized. Please log in to manage landing pages." };
  if (
    typeof publish !== "boolean" ||
    (expectedUpdatedAt !== null && !isValidVersion(expectedUpdatedAt))
  ) {
    return { success: false, error: "The save request is invalid. Reload this page and try again." };
  }
  if (id !== undefined && !isValidUuid(id)) {
    return { success: false, error: "The landing page ID is invalid." };
  }

  try {
    const draft = validateLandingPageDraft(input);
    if (publish) {
      if (!draft.content.title || !draft.content.hero.heading) {
        return { success: false, error: "Add a page title and hero H1 heading before publishing." };
      }
      if (!draft.content.seo.title || !draft.content.seo.description) {
        return { success: false, error: "Add an SEO title and meta description before publishing." };
      }
      const hasBodyContent = Boolean(draft.content.hero.description.trim()) ||
        draft.content.sections.some((section) => {
          switch (section.type) {
            case "rich_text":
              return Boolean(section.body.trim());
            case "services":
              return section.items.some((item) => Boolean(item.title.trim() || item.description.trim()));
            case "pricing":
              return Boolean(section.introduction.trim()) ||
                section.items.some((item) => Boolean(item.name.trim() || item.details.trim()));
            case "testimonials":
              return section.items.some((item) => Boolean(item.quote.trim()));
            case "faq":
              return section.items.some((item) => Boolean(item.question.trim() || item.answer.trim()));
            case "locations":
              return Boolean(section.introduction.trim() || section.locations.some((location) => location.trim()));
            case "cta":
              return Boolean(section.body.trim() || section.buttonText.trim());
          }
        });
      if (!hasBodyContent) {
        return { success: false, error: "Add meaningful page content before publishing." };
      }
    }

    let currentSlug: string | null = null;
    if (id) {
      const current = await getAdminLandingPageRecord(id);
      if (current.error) return { success: false, error: current.error };
      if (!current.data) return { success: false, error: "This landing page no longer exists." };
      currentSlug = current.data.published_slug;
    }
    const result = await saveLandingPageRecord(draft, expectedUpdatedAt, publish, user.email, id);
    if (!result.success || !result.record) {
      return { success: false, error: result.error || "Could not save this landing page." };
    }

    revalidateAdminLandingPages();
    revalidatePath(`/admin/landing-pages/${result.record.id}`);
    if (publish) {
      updateTag("landing-pages");
      updateTag(`landing-page:${draft.slug}`);
      if (currentSlug && currentSlug !== draft.slug) updateTag(`landing-page:${currentSlug}`);
      revalidatePath("/sitemap.xml");
      if (currentSlug) revalidatePath(`/${currentSlug}`);
      revalidatePath(`/${draft.slug}`);
    }

    return {
      success: true,
      id: result.record.id,
      updatedAt: result.record.updated_at,
      slug: result.record.slug,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Could not validate this landing page.",
    };
  }
}

export async function duplicateLandingPageAction(id: string): Promise<LandingPageActionResponse> {
  const user = await getAuthenticatedAdmin();
  if (!user) return { success: false, error: "Unauthorized. Please log in to manage landing pages." };
  if (!isValidUuid(id)) {
    return { success: false, error: "The landing page ID is invalid." };
  }

  const result = await duplicateLandingPageRecord(id, user.email);
  if (!result.success || !result.record) {
    return { success: false, error: result.error || "Could not duplicate this landing page." };
  }
  revalidateAdminLandingPages();
  return {
    success: true,
    id: result.record.id,
    updatedAt: result.record.updated_at,
    slug: result.record.slug,
  };
}

export async function deleteLandingPageAction(
  id: string,
  expectedUpdatedAt: string
): Promise<LandingPageActionResponse> {
  const user = await getAuthenticatedAdmin();
  if (!user) return { success: false, error: "Unauthorized. Please log in to manage landing pages." };
  if (!isValidUuid(id) || !isValidVersion(expectedUpdatedAt)) {
    return { success: false, error: "The delete request is invalid. Reload and try again." };
  }

  const current = await getAdminLandingPageRecord(id);
  if (current.error) return { success: false, error: current.error };
  if (!current.data) return { success: false, error: "This landing page no longer exists." };

  const result = await deleteLandingPageRecord(id, expectedUpdatedAt);
  if (!result.success) return { success: false, error: result.error };
  revalidateAdminLandingPages();
  if (current.data.published_slug) {
    updateTag("landing-pages");
    updateTag(`landing-page:${current.data.published_slug}`);
    revalidatePath("/sitemap.xml");
    revalidatePath(`/${current.data.published_slug}`);
  }
  return { success: true };
}

export async function unpublishLandingPageAction(
  id: string,
  expectedUpdatedAt: string
): Promise<LandingPageActionResponse> {
  const user = await getAuthenticatedAdmin();
  if (!user) return { success: false, error: "Unauthorized. Please log in to manage landing pages." };
  if (!isValidUuid(id) || !isValidVersion(expectedUpdatedAt)) {
    return { success: false, error: "The unpublish request is invalid. Reload and try again." };
  }

  const current = await getAdminLandingPageRecord(id);
  if (current.error) return { success: false, error: current.error };
  if (!current.data?.published_slug) {
    return { success: false, error: "This landing page is not currently published." };
  }
  const result = await unpublishLandingPageRecord(id, expectedUpdatedAt, user.email);
  if (!result.success || !result.record) {
    return { success: false, error: result.error || "Could not unpublish this landing page." };
  }
  revalidateAdminLandingPages();
  updateTag("landing-pages");
  updateTag(`landing-page:${current.data.published_slug}`);
  revalidatePath("/sitemap.xml");
  revalidatePath(`/${current.data.published_slug}`);
  return { success: true, updatedAt: result.record.updated_at };
}
