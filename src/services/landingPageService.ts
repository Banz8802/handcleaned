import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase/server";
import type { LandingPageDraft, LandingPageRecord } from "@/lib/landing-pages/landingPages";

const TABLE = "landing_pages";
const REDIRECTS_TABLE = "landing_page_redirects";

function getPublicSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}

function getPublicQuery(table: string, search: Record<string, string>, tags: string[]) {
  const config = getPublicSupabaseConfig();
  if (!config) {
    throw new Error("[landingPages] Public Supabase configuration is missing.");
  }
  const url = new URL(`/rest/v1/${table}`, config.url);
  for (const [key, value] of Object.entries(search)) url.searchParams.set(key, value);
  return {
    url,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
    },
    cache: "force-cache" as const,
    next: { revalidate: 3600, tags },
  };
}

async function readPublicRows<T>(options: NonNullable<ReturnType<typeof getPublicQuery>>, context: string): Promise<T[]> {
  try {
    const response = await fetch(options.url, options);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json() as T[];
  } catch (error) {
    console.error(`[landingPages] ${context}:`, error instanceof Error ? error.message : String(error));
    throw new Error(`Could not load published landing page data (${context}).`);
  }
}

export async function getAdminLandingPageRecords(): Promise<{
  data: LandingPageRecord[];
  error?: string;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { data: [], error: "Landing page database access is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server." };
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select("id, slug, draft_data, published_slug, published_data, published_at, created_at, updated_at, updated_by")
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("[landingPages] Could not load landing page records:", error.message);
    return { data: [], error: "Could not load landing pages. Check the landing-page migration and database connection." };
  }
  return { data: (data || []) as LandingPageRecord[] };
}

export async function getAdminLandingPageRecord(id: string): Promise<{
  data: LandingPageRecord | null;
  error?: string;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { data: null, error: "Landing page database access is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server." };
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select("id, slug, draft_data, published_slug, published_data, published_at, created_at, updated_at, updated_by")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("[landingPages] Could not load landing page:", error.message);
    return { data: null, error: "Could not load this landing page." };
  }
  return { data: data as LandingPageRecord | null };
}

export async function getAdminLandingPageRecordBySlug(slug: string): Promise<{
  data: LandingPageRecord | null;
  error?: string;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { data: null, error: "Landing page database access is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server." };
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select("id, slug, draft_data, published_slug, published_data, published_at, created_at, updated_at, updated_by")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error("[landingPages] Could not load landing page preview:", error.message);
    return { data: null, error: "Could not load this landing page preview." };
  }
  return { data: data as LandingPageRecord | null };
}

export async function isLandingPageSlugAvailable(
  slug: string,
  excludeId?: string
): Promise<{ available: boolean; error?: string }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { available: false, error: "Landing page database access is not configured." };
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select("id, slug, published_slug")
    .or(`slug.eq.${slug},published_slug.eq.${slug}`);
  if (error) {
    console.error("[landingPages] Could not check slug availability:", error.message);
    return { available: false, error: "Could not verify whether that slug is available." };
  }

  const otherPageOwnsSlug = (data || []).some((record) => record.id !== excludeId);
  const { data: redirect, error: redirectError } = await supabase
    .from(REDIRECTS_TABLE)
    .select("old_slug, page_id")
    .eq("old_slug", slug)
    .maybeSingle();
  if (redirectError) {
    console.error("[landingPages] Could not check slug redirects:", redirectError.message);
    return { available: false, error: "Could not verify whether that slug is available." };
  }

  const redirectOwnedByOtherPage = Boolean(redirect && redirect.page_id !== excludeId);
  return { available: !otherPageOwnsSlug && !redirectOwnedByOtherPage };
}

export async function saveLandingPageRecord(
  draft: LandingPageDraft,
  expectedUpdatedAt: string | null,
  publish: boolean,
  updatedBy: string,
  id?: string
): Promise<{ success: boolean; error?: string; record?: LandingPageRecord }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { success: false, error: "Landing page database access is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server." };
  }

  if (id) {
    const { data: current, error: lookupError } = await supabase
      .from(TABLE)
      .select("updated_at")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) {
      console.error("[landingPages] Could not check record version:", lookupError.message);
      return { success: false, error: "Could not verify the current landing page. Please try again." };
    }
    if (!current || current.updated_at !== expectedUpdatedAt) {
      return {
        success: false,
        error: "This landing page changed in another session. Reload it before saving to avoid overwriting those changes.",
      };
    }
  } else if (expectedUpdatedAt !== null) {
    return { success: false, error: "The new landing page version is invalid. Reload and try again." };
  }

  const slugCheck = await isLandingPageSlugAvailable(draft.slug, id);
  if (slugCheck.error) return { success: false, error: slugCheck.error };
  if (!slugCheck.available) return { success: false, error: "That slug is already in use or reserved by a previous URL." };

  const now = new Date().toISOString();
  const values = {
    slug: draft.slug,
    draft_data: draft,
    ...(publish ? { published_slug: draft.slug, published_data: draft, published_at: now } : {}),
    updated_at: now,
    updated_by: updatedBy,
  };

  const writeResult = id
    ? await supabase
      .from(TABLE)
      .update(values)
      .eq("id", id)
      .eq("updated_at", expectedUpdatedAt)
      .select("id, slug, draft_data, published_slug, published_data, published_at, created_at, updated_at, updated_by")
      .maybeSingle()
    : await supabase
      .from(TABLE)
      .insert({
        ...values,
        published_slug: publish ? draft.slug : null,
        published_data: publish ? draft : null,
        published_at: publish ? now : null,
      })
      .select("id, slug, draft_data, published_slug, published_data, published_at, created_at, updated_at, updated_by")
      .maybeSingle();

  if (writeResult.error) {
    console.error("[landingPages] Could not save record:", writeResult.error.message);
    if (writeResult.error.code === "23505") {
      return { success: false, error: "That slug is already in use. Choose a different slug." };
    }
    return { success: false, error: "Could not save this landing page. Confirm the migration has been applied and try again." };
  }
  if (!writeResult.data) {
    return {
      success: false,
      error: "This landing page changed in another session. Reload it before saving to avoid overwriting those changes.",
    };
  }

  return { success: true, record: writeResult.data as LandingPageRecord };
}

export async function duplicateLandingPageRecord(
  id: string,
  updatedBy: string
): Promise<{ success: boolean; error?: string; record?: LandingPageRecord }> {
  const source = await getAdminLandingPageRecord(id);
  if (source.error) return { success: false, error: source.error };
  if (!source.data) return { success: false, error: "This landing page no longer exists." };

  for (let suffix = 1; suffix <= 100; suffix += 1) {
    const tail = suffix === 1 ? "-copy" : `-copy-${suffix}`;
    const slug = `${source.data.slug.slice(0, 80 - tail.length).replace(/-+$/g, "")}${tail}`;
    const check = await isLandingPageSlugAvailable(slug);
    if (check.error) return { success: false, error: check.error };
    if (check.available) {
      const title = source.data.draft_data.content.title;
      const draft: LandingPageDraft = {
        ...source.data.draft_data,
        slug,
        content: {
          ...source.data.draft_data.content,
          title: `${title.slice(0, 193)} (copy)`.trim(),
        },
      };
      return saveLandingPageRecord(draft, null, false, updatedBy);
    }
  }
  return { success: false, error: "Could not find an available duplicate slug. Choose another slug manually." };
}

export async function deleteLandingPageRecord(
  id: string,
  expectedUpdatedAt: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { success: false, error: "Landing page database access is not configured." };
  }

  const { data, error } = await supabase
    .from(TABLE)
    .delete()
    .eq("id", id)
    .eq("updated_at", expectedUpdatedAt)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[landingPages] Could not delete record:", error.message);
    return { success: false, error: "Could not delete this landing page." };
  }
  if (!data) {
    return { success: false, error: "This landing page changed or was removed in another session. Reload and try again." };
  }
  return { success: true };
}

export async function unpublishLandingPageRecord(
  id: string,
  expectedUpdatedAt: string,
  updatedBy: string
): Promise<{ success: boolean; error?: string; record?: LandingPageRecord }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { success: false, error: "Landing page database access is not configured." };
  }
  const { data, error } = await supabase
    .from(TABLE)
    .update({
      published_slug: null,
      published_data: null,
      published_at: null,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    })
    .eq("id", id)
    .eq("updated_at", expectedUpdatedAt)
    .select("id, slug, draft_data, published_slug, published_data, published_at, created_at, updated_at, updated_by")
    .maybeSingle();
  if (error) {
    console.error("[landingPages] Could not unpublish record:", error.message);
    return { success: false, error: "Could not unpublish this landing page." };
  }
  if (!data) {
    return { success: false, error: "This landing page changed in another session. Reload it before unpublishing." };
  }
  return { success: true, record: data as LandingPageRecord };
}

export async function getPublishedLandingPage(slug: string): Promise<LandingPageDraft | null> {
  const options = getPublicQuery(TABLE, {
    select: "published_data",
    published_slug: `eq.${slug}`,
    limit: "1",
  }, [`landing-page:${slug}`, "landing-pages"]);
  const rows = await readPublicRows<{ published_data: LandingPageDraft | null }>(options, `published page read failed for ${slug}`);
  return rows[0]?.published_data ?? null;
}

export async function getPublishedLandingPageRedirect(slug: string): Promise<string | null> {
  const options = getPublicQuery(REDIRECTS_TABLE, {
    select: "target_slug",
    old_slug: `eq.${slug}`,
    limit: "1",
  }, [`landing-page:${slug}`, "landing-pages"]);
  const rows = await readPublicRows<{ target_slug: string }>(options, `redirect read failed for ${slug}`);
  return rows[0]?.target_slug || null;
}

export async function getPublishedLandingPages(): Promise<Array<{
  slug: string;
  draft: LandingPageDraft;
  updatedAt: string;
}>> {
  const options = getPublicQuery(TABLE, {
    select: "published_slug,published_data,updated_at",
    published_data: "not.is.null",
  }, ["landing-pages"]);
  const rows = await readPublicRows<{
    published_slug: string | null;
    published_data: LandingPageDraft | null;
    updated_at: string;
  }>(options, "published page listing failed");
  return rows.flatMap((row) =>
    row.published_slug && row.published_data?.content.seo.robotsIndex
      ? [{ slug: row.published_slug, draft: row.published_data, updatedAt: row.updated_at }]
      : []
  );
}
