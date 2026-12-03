import type { PageSeoContent, PageSeoRecord, SeoPageDefinition } from "@/lib/seo/pageSeo";

export type SeoStatus = "Missing" | "Needs Improvement" | "Complete";
export type PublicationStatus = "Published" | "Draft Changes" | "Not Published";

export interface SeoAudit {
  status: SeoStatus;
  missingFields: string[];
  recommendations: string[];
}

export interface SeoEvaluation {
  seoStatus: SeoStatus;
  publicationStatus: PublicationStatus;
  auditedData: PageSeoContent;
  audit: SeoAudit;
  changedFields: string[];
  draftAudit: SeoAudit | null;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function isImageUrl(value: string): boolean {
  const trimmed = value.trim();
  return (trimmed.startsWith("/") && !trimmed.startsWith("//")) || isHttpUrl(trimmed);
}

export function auditSeoContent(
  data: PageSeoContent,
  definition?: SeoPageDefinition
): SeoAudit {
  const missingFields: string[] = [];
  const recommendations: string[] = [];
  const title = data.seo_title.trim();
  const description = data.meta_description.trim();

  if (!title) {
    missingFields.push("SEO title is required.");
  } else if (title.length < 30 || title.length > 60) {
    recommendations.push(`SEO title is ${title.length} characters; recommended range is 30–60.`);
  }

  if (!description) {
    missingFields.push("Meta description is required.");
  } else if (description.length < 70 || description.length > 160) {
    recommendations.push(`Meta description is ${description.length} characters; recommended range is 70–160.`);
  }

  if (!data.h1_heading.trim()) {
    missingFields.push("H1 heading is required.");
  }
  if (!data.focus_keywords.some((keyword) => keyword.trim())) {
    missingFields.push("At least one focus keyword is required.");
  }
  if (!isHttpUrl(data.canonical_url.trim())) {
    missingFields.push("Canonical URL must be a valid absolute HTTP(S) URL.");
  }
  if (!data.og_title.trim() && !title) {
    missingFields.push("Open Graph title needs a value or an SEO title to use as fallback.");
  }
  if (!data.og_description.trim() && !description) {
    missingFields.push("Open Graph description needs a value or a meta description to use as fallback.");
  }
  if (!isImageUrl(data.og_image)) {
    missingFields.push("Open Graph image must have a valid URL.");
  }

  for (const [id, heading] of Object.entries(data.h2_headings)) {
    if (typeof heading !== "string" || !heading.trim()) {
      const label = definition?.h2.find((item) => item.id === id)?.label || id.replace(/[-_]/g, " ");
      missingFields.push(`H2 heading "${label}" must not be blank.`);
    }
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

function equalStringArrays(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function equalStringRecords(left: Record<string, string>, right: Record<string, string>): boolean {
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return leftKeys.length === rightKeys.length &&
    leftKeys.every((key, index) => key === rightKeys[index] && left[key] === right[key]);
}

export function getChangedSeoFields(
  draft: PageSeoContent,
  published: PageSeoContent
): string[] {
  const changed: Array<[boolean, string]> = [
    [draft.seo_title !== published.seo_title, "SEO title"],
    [draft.meta_description !== published.meta_description, "Meta description"],
    [!equalStringArrays(draft.focus_keywords, published.focus_keywords), "Focus keywords"],
    [draft.h1_heading !== published.h1_heading, "H1 heading"],
    [!equalStringRecords(draft.h2_headings, published.h2_headings), "H2 headings"],
    [draft.canonical_url !== published.canonical_url, "Canonical URL"],
    [
      draft.robots_index !== published.robots_index || draft.robots_follow !== published.robots_follow,
      "Robots directives",
    ],
    [draft.og_title !== published.og_title, "Open Graph title"],
    [draft.og_description !== published.og_description, "Open Graph description"],
    [draft.og_image !== published.og_image, "Open Graph image"],
  ];

  return changed.filter(([hasChanged]) => hasChanged).map(([, field]) => field);
}

export function evaluateSeoRecord(
  record: PageSeoRecord | null,
  defaults: PageSeoContent,
  definition?: SeoPageDefinition
): SeoEvaluation {
  const draftData = record || defaults;
  const publishedData = record?.is_published ? record.published_data : null;
  const changedFields = publishedData ? getChangedSeoFields(draftData, publishedData) : [];
  const publicationStatus: PublicationStatus = !publishedData
    ? "Not Published"
    : changedFields.length
      ? "Draft Changes"
      : "Published";
  const auditedData = publishedData || draftData;
  const audit = auditSeoContent(auditedData, definition);

  return {
    seoStatus: audit.status,
    publicationStatus,
    auditedData,
    audit,
    changedFields,
    draftAudit: publishedData && changedFields.length
      ? auditSeoContent(draftData, definition)
      : null,
  };
}
