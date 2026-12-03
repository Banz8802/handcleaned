"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getSeoPage, type PageSeoContent } from "@/lib/seo/pageSeo";
import { getAdminSession } from "@/services/adminAuthService";
import { savePageSeoRecord } from "@/services/pageSeoService";

export interface PageSeoActionResponse {
  success: boolean;
  error?: string;
  updatedAt?: string;
}

function cleanText(value: unknown, maxLength: number, field: string): string {
  if (typeof value !== "string") {
    throw new Error(`${field} must be text.`);
  }
  const cleaned = value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (cleaned.length > maxLength) {
    throw new Error(`${field} must be ${maxLength} characters or fewer.`);
  }
  return cleaned;
}

function validateWebUrl(value: string, field: string): string {
  if (!value) {
    return "";
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error();
    }
    return parsed.toString();
  } catch {
    throw new Error(`${field} must be a complete http or https URL.`);
  }
}

function validateImage(value: string): string {
  if (!value) {
    return "";
  }
  if (value.startsWith("/") && !value.startsWith("//")) {
    return value;
  }
  return validateWebUrl(value, "Open Graph image");
}

function validateSeoContent(input: unknown, slug: string): PageSeoContent {
  const page = getSeoPage(slug);
  if (!page || typeof input !== "object" || input === null) {
    throw new Error("Invalid page SEO settings.");
  }

  const data = input as Record<string, unknown>;
  if (typeof data.robots_index !== "boolean" || typeof data.robots_follow !== "boolean") {
    throw new Error("Robots settings must be enabled or disabled.");
  }
  if (!Array.isArray(data.focus_keywords) || data.focus_keywords.length > 20) {
    throw new Error("Enter no more than 20 focus keywords.");
  }
  if (typeof data.h2_headings !== "object" || data.h2_headings === null || Array.isArray(data.h2_headings)) {
    throw new Error("H2 headings must be provided as a list.");
  }

  const incomingHeadings = data.h2_headings as Record<string, unknown>;
  const headingIds = new Set(page.h2.map((heading) => heading.id));
  if (Object.keys(incomingHeadings).some((id) => !headingIds.has(id))) {
    throw new Error("The H2 heading list contains an unsupported field.");
  }
  const h2Headings = Object.fromEntries(
    page.h2.map((heading) => [
      heading.id,
      cleanText(incomingHeadings[heading.id] ?? "", 300, `${heading.label} heading`),
    ])
  );

  const keywords = data.focus_keywords.map((keyword, index) =>
    cleanText(keyword, 80, `Focus keyword ${index + 1}`)
  ).filter(Boolean);

  return {
    seo_title: cleanText(data.seo_title, 160, "SEO title"),
    meta_description: cleanText(data.meta_description, 500, "Meta description"),
    focus_keywords: [...new Set(keywords)],
    h1_heading: cleanText(data.h1_heading, 300, "H1 heading"),
    h2_headings: h2Headings,
    canonical_url: validateWebUrl(cleanText(data.canonical_url, 2048, "Canonical URL"), "Canonical URL"),
    robots_index: data.robots_index,
    robots_follow: data.robots_follow,
    og_title: cleanText(data.og_title, 160, "Open Graph title"),
    og_description: cleanText(data.og_description, 500, "Open Graph description"),
    og_image: validateImage(cleanText(data.og_image, 2048, "Open Graph image")),
  };
}

export async function savePageSeoAction(
  pageSlug: string,
  input: unknown,
  expectedUpdatedAt: string | null,
  publish: boolean
): Promise<PageSeoActionResponse> {
  const session = await getAdminSession();
  if (!session.authenticated || !session.user) {
    return { success: false, error: "Unauthorized. Please log in to manage SEO settings." };
  }
  if (typeof publish !== "boolean") {
    return { success: false, error: "Choose whether to save a draft or publish changes." };
  }

  try {
    const page = getSeoPage(pageSlug);
    if (!page) {
      return { success: false, error: "This page is not supported by SEO Management." };
    }
    if (
      expectedUpdatedAt !== null &&
      (typeof expectedUpdatedAt !== "string" || Number.isNaN(Date.parse(expectedUpdatedAt)))
    ) {
      return { success: false, error: "The SEO settings version is invalid. Reload this page and try again." };
    }

    const content = validateSeoContent(input, pageSlug);
    const result = await savePageSeoRecord(
      pageSlug,
      content,
      expectedUpdatedAt,
      publish,
      session.user.email
    );
    if (!result.success) {
      return { success: false, error: result.error };
    }

    revalidatePath("/admin/seo");
    revalidatePath(`/admin/seo/${pageSlug}`);
    revalidatePath("/seo");
    revalidatePath(`/seo/${pageSlug}`);
    if (publish) {
      updateTag("page-seo");
      revalidatePath(page.path);
    }

    return { success: true, updatedAt: result.updatedAt };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Could not save SEO settings.",
    };
  }
}
