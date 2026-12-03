import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  getSeoDefaults,
  getSeoPage,
  SEO_PAGES,
  type PageSeoContent,
  type PageSeoRecord,
} from "@/lib/seo/pageSeo";
import {
  buildPageMetadata,
  defaultSeoConfig,
  SITE_URL,
  type PageKey,
} from "@/lib/seo/seoConfig";
import type { Metadata } from "next";

type DatabasePageSeo = PageSeoRecord;

export async function getAdminPageSeoRecords(): Promise<{
  data?: PageSeoRecord[];
  error?: string;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { error: "SEO database access is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server." };
  }

  const { data, error } = await supabase
    .from("page_seo")
    .select("*")
    .order("page_name");

  if (error) {
    console.error("[pageSeo] Could not load page SEO records:", error.message);
    return { error: "Could not load SEO settings. Check the page_seo migration and database connection." };
  }

  return { data: (data || []) as DatabasePageSeo[] };
}

export async function getPublishedPageSeo(pageSlug: string): Promise<PageSeoContent | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !publicKey) {
    return null;
  }

  const query = new URL("/rest/v1/page_seo", supabaseUrl);
  query.searchParams.set("select", "published_data");
  query.searchParams.set("page_slug", `eq.${pageSlug}`);
  query.searchParams.set("is_published", "eq.true");
  query.searchParams.set("limit", "1");

  try {
    const response = await fetch(query, {
      headers: {
        apikey: publicKey,
        Authorization: `Bearer ${publicKey}`,
      },
      cache: "force-cache",
      next: { revalidate: 3600, tags: [`page-seo:${pageSlug}`, "page-seo"] },
    });

    if (!response.ok) {
      console.error(`[pageSeo] Published SEO read failed for ${pageSlug}: HTTP ${response.status}`);
      return null;
    }

    const rows = (await response.json()) as Array<{ published_data: PageSeoContent | null }>;
    return rows[0]?.published_data ?? null;
  } catch (error) {
    console.error(
      `[pageSeo] Published SEO read failed for ${pageSlug}:`,
      error instanceof Error ? error.message : String(error)
    );
    return null;
  }
}

export async function getPublishedMetadata(pageSlug: PageKey): Promise<Metadata> {
  const definition = getSeoPage(pageSlug);
  if (!definition) {
    throw new Error(`Unknown SEO page key: ${pageSlug}`);
  }

  const settings = await getPublishedPageSeo(pageSlug);
  if (!settings) {
    return buildPageMetadata(pageSlug);
  }

  const fallback = getSeoDefaults(definition);
  const title = settings.seo_title.trim() || fallback.seo_title;
  const description = settings.meta_description.trim() || fallback.meta_description;
  const canonical = settings.canonical_url.trim() || fallback.canonical_url;
  const ogTitle = settings.og_title.trim() || title;
  const ogDescription = settings.og_description.trim() || description;
  const ogImage = settings.og_image.trim() || fallback.og_image;

  return {
    title: { absolute: title },
    description,
    keywords: settings.focus_keywords.length ? settings.focus_keywords : fallback.focus_keywords,
    alternates: { canonical },
    robots: {
      index: settings.robots_index,
      follow: settings.robots_follow,
      googleBot: {
        index: settings.robots_index,
        follow: settings.robots_follow,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    openGraph: {
      type: "website",
      title: ogTitle,
      description: ogDescription,
      url: canonical,
      siteName: defaultSeoConfig.siteName,
      locale: defaultSeoConfig.locale,
      images: [{ url: ogImage, width: 1200, height: 630, alt: ogTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: [ogImage],
    },
  };
}

export async function getAdminPageSeoDashboard(): Promise<{
  pages: Array<{ definition: (typeof SEO_PAGES)[number]; record: PageSeoRecord | null }>;
  error?: string;
}> {
  const result = await getAdminPageSeoRecords();
  if (result.error) {
    return {
      pages: SEO_PAGES.map((definition) => ({ definition, record: null })),
      error: result.error,
    };
  }

  const records = new Map((result.data || []).map((record) => [record.page_slug, record]));
  return {
    pages: SEO_PAGES.map((definition) => {
      const record = records.get(definition.slug) || null;
      return { definition, record };
    }),
  };
}

export async function savePageSeoRecord(
  pageSlug: string,
  data: PageSeoContent,
  expectedUpdatedAt: string | null,
  publish: boolean,
  updatedBy: string
): Promise<{ success: boolean; error?: string; updatedAt?: string }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { success: false, error: "SEO database access is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server." };
  }

  const definition = SEO_PAGES.find((page) => page.slug === pageSlug);
  if (!definition) {
    return { success: false, error: "This page is not supported by SEO Management." };
  }

  const { data: current, error: lookupError } = await supabase
    .from("page_seo")
    .select("updated_at")
    .eq("page_slug", pageSlug)
    .maybeSingle();

  if (lookupError) {
    console.error("[pageSeo] Could not check record version:", lookupError.message);
    return { success: false, error: "Could not verify the current SEO settings. Please try again." };
  }

  const currentUpdatedAt = current?.updated_at ?? null;
  if (currentUpdatedAt !== expectedUpdatedAt) {
    return {
      success: false,
      error: "These SEO settings changed in another session. Reload the page before saving to avoid overwriting those changes.",
    };
  }

  const now = new Date().toISOString();
  const values = {
    page_slug: definition.slug,
    page_name: definition.name,
    page_url: new URL(definition.path, SITE_URL).toString(),
    ...data,
    is_published: publish || undefined,
    ...(publish ? { published_data: data, published_at: now } : {}),
    updated_at: now,
    updated_by: updatedBy,
  };

  const writeResult = expectedUpdatedAt
    ? await supabase
      .from("page_seo")
      .update(values)
      .eq("page_slug", pageSlug)
      .eq("updated_at", expectedUpdatedAt)
      .select("updated_at")
      .maybeSingle()
    : await supabase
      .from("page_seo")
      .insert(values)
      .select("updated_at")
      .maybeSingle();
  const { data: saved, error: saveError } = writeResult;

  if (saveError || !saved) {
    if (saveError) {
      console.error("[pageSeo] Could not save record:", saveError.message);
    }
    if (saveError?.code === "23505" || (!saveError && expectedUpdatedAt)) {
      return {
        success: false,
        error: "These SEO settings changed in another session. Reload the page before saving to avoid overwriting those changes.",
      };
    }
    return {
      success: false,
      error: "Could not save SEO settings. Please confirm the database migration has been applied and try again.",
    };
  }

  return { success: true, updatedAt: saved.updated_at };
}
