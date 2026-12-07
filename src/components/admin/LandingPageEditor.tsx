"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  deleteLandingPageAction,
  saveLandingPageAction,
  unpublishLandingPageAction,
} from "@/app/actions/landingPageActions";
import {
  auditLandingPage,
  createEmptySection,
  LANDING_PAGE_SECTION_TYPES,
  type LandingPageContent,
  type LandingPageDraft,
  type LandingPageHero,
  type LandingPageSection,
  type LandingPageSeo,
} from "@/lib/landing-pages/landingPages";

const fieldClass = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15";
const landingPageCategories = ["Residential", "Airbnb", "Commercial", "Office", "Service Areas", "General"];

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-slate-500">{hint}</span>}
    </label>
  );
}

function updateSectionById(
  sections: LandingPageSection[],
  id: string,
  updater: (section: LandingPageSection) => LandingPageSection
): LandingPageSection[] {
  return sections.map((section) => section.id === id ? updater(section) : section);
}

function sectionItemsText(section: LandingPageSection): string {
  switch (section.type) {
    case "services":
      return section.items.map((item) =>
        [item.title, item.description, item.imageUrl, item.imageAlt, item.href].join(" | ")
      ).join("\n");
    case "pricing":
      return section.items.map((item) => [item.name, item.price, item.details].join(" | ")).join("\n");
    case "testimonials":
      return section.items.map((item) => [item.quote, item.name, item.role].join(" | ")).join("\n");
    case "faq":
      return section.items.map((item) => [item.question, item.answer].join(" | ")).join("\n");
    default:
      return "";
  }
}

function updateSectionItemsFromText(section: LandingPageSection, text: string): LandingPageSection {
  const rows = text.split("\n").map((line) => line.split("|").map((part) => part.trim())).filter((row) => row.some(Boolean));
  switch (section.type) {
    case "services":
      return {
        ...section,
        items: rows.map((row) => ({
          title: row[0] || "",
          description: row[1] || "",
          imageUrl: row[2] || "",
          imageAlt: row[3] || "",
          href: row[4] || "",
        })),
      };
    case "pricing":
      return {
        ...section,
        items: rows.map((row) => ({ name: row[0] || "", price: row[1] || "", details: row[2] || "" })),
      };
    case "testimonials":
      return {
        ...section,
        items: rows.map((row) => ({ quote: row[0] || "", name: row[1] || "", role: row[2] || "" })),
      };
    case "faq":
      return {
        ...section,
        items: rows.map((row) => ({ question: row[0] || "", answer: row[1] || "" })),
      };
    default:
      return section;
  }
}

function sectionItemHint(type: LandingPageSection["type"]): string {
  switch (type) {
    case "services":
      return "One service per line: title | description | image URL | image alt text | link URL";
    case "pricing":
      return "One option per line: name | price | details. Enter only confirmed pricing.";
    case "testimonials":
      return "One testimonial per line: quote | name | role. Use approved customer quotes only.";
    case "faq":
      return "One FAQ per line: question | answer";
    default:
      return "";
  }
}

function SectionEditor({
  section,
  index,
  total,
  onChange,
  onMove,
  onRemove,
}: {
  section: LandingPageSection;
  index: number;
  total: number;
  onChange: (section: LandingPageSection) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-bold capitalize text-[#1A2E44]">{section.type.replace("_", " ")} section</p>
        <div className="flex gap-2">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move section up" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm disabled:opacity-40">↑</button>
          <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Move section down" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm disabled:opacity-40">↓</button>
          <button type="button" onClick={onRemove} className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-sm font-bold text-rose-700 hover:bg-rose-50">Remove</button>
        </div>
      </div>
      <div className="mt-4 grid gap-4">
        <Field label="Section heading (H2)">
          <input value={section.heading} onChange={(event) => onChange({ ...section, heading: event.target.value })} className={fieldClass} />
        </Field>
        {section.type === "services" && (
          <Field label="Section background">
            <select
              value={section.background ?? "default"}
              onChange={(event) => onChange({
                ...section,
                background: event.target.value === "dark-blue" ? "dark-blue" : "default",
              })}
              className={fieldClass}
            >
              <option value="default">Default</option>
              <option value="dark-blue">Dark blue</option>
            </select>
          </Field>
        )}
        {section.type === "rich_text" && (
          <Field label="Text">
            <textarea rows={5} value={section.body} onChange={(event) => onChange({ ...section, body: event.target.value })} className={fieldClass} />
          </Field>
        )}
        {section.type === "pricing" && (
          <Field label="Introduction">
            <textarea rows={3} value={section.introduction} onChange={(event) => onChange({ ...section, introduction: event.target.value })} className={fieldClass} />
          </Field>
        )}
        {section.type === "locations" && (
          <>
            <Field label="Introduction">
              <textarea rows={3} value={section.introduction} onChange={(event) => onChange({ ...section, introduction: event.target.value })} className={fieldClass} />
            </Field>
            <Field label="Service areas" hint="Enter one location per line.">
              <textarea
                rows={5}
                value={section.locations.join("\n")}
                onChange={(event) => onChange({ ...section, locations: event.target.value.split("\n") })}
                className={fieldClass}
              />
            </Field>
          </>
        )}
        {section.type === "cta" && (
          <>
            <Field label="Text">
              <textarea rows={3} value={section.body} onChange={(event) => onChange({ ...section, body: event.target.value })} className={fieldClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Button text">
                <input value={section.buttonText} onChange={(event) => onChange({ ...section, buttonText: event.target.value })} className={fieldClass} />
              </Field>
              <Field label="Button URL">
                <input value={section.buttonUrl} onChange={(event) => onChange({ ...section, buttonUrl: event.target.value })} className={fieldClass} />
              </Field>
            </div>
          </>
        )}
        {["services", "pricing", "testimonials", "faq"].includes(section.type) && (
          <Field label="Items" hint={sectionItemHint(section.type)}>
            <textarea
              rows={Math.max(5, Math.min(12, sectionItemsText(section).split("\n").length + 2))}
              value={sectionItemsText(section)}
              onChange={(event) => onChange(updateSectionItemsFromText(section, event.target.value))}
              className={`${fieldClass} font-mono text-xs`}
            />
          </Field>
        )}
      </div>
    </article>
  );
}

export function LandingPageEditor({
  initialDraft,
  initialUpdatedAt,
  pageId,
  isPublished,
  initialPublishedSlug,
  mediaImages,
  databaseError,
}: {
  initialDraft: LandingPageDraft;
  initialUpdatedAt: string | null;
  pageId?: string;
  isPublished: boolean;
  initialPublishedSlug?: string | null;
  mediaImages: string[];
  databaseError?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initialDraft);
  const [savedSnapshot, setSavedSnapshot] = useState(JSON.stringify(initialDraft));
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [currentId, setCurrentId] = useState(pageId);
  const [published, setPublished] = useState(isPublished);
  const [publishedSlug, setPublishedSlug] = useState(initialPublishedSlug || null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [sectionType, setSectionType] = useState<LandingPageSection["type"]>("rich_text");
  const [keywordsText, setKeywordsText] = useState(initialDraft.content.seo.focusKeywords.join(", "));
  const [savedKeywordsText, setSavedKeywordsText] = useState(initialDraft.content.seo.focusKeywords.join(", "));
  const [structuredDataText, setStructuredDataText] = useState(
    initialDraft.content.seo.structuredData ? JSON.stringify(initialDraft.content.seo.structuredData, null, 2) : ""
  );
  const [savedStructuredDataText, setSavedStructuredDataText] = useState(
    initialDraft.content.seo.structuredData ? JSON.stringify(initialDraft.content.seo.structuredData, null, 2) : ""
  );
  const [structuredDataError, setStructuredDataError] = useState("");
  const dirty = JSON.stringify(draft) !== savedSnapshot ||
    keywordsText !== savedKeywordsText ||
    structuredDataText !== savedStructuredDataText;
  const audit = useMemo(() => auditLandingPage(draft), [draft]);
  const canPreview = Boolean(currentId && draft.slug && !dirty && !saving);
  const previewUrl = `/${encodeURIComponent(draft.slug)}?preview=draft`;

  useEffect(() => {
    if (!dirty) return;
    const warnOnExit = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnOnExit);
    const warnOnInternalNavigation = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const link = event.target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin || destination.href === window.location.href) return;
      if (!window.confirm("You have unsaved landing page changes. Leave without saving?")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener("click", warnOnInternalNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", warnOnExit);
      document.removeEventListener("click", warnOnInternalNavigation, true);
    };
  }, [dirty]);

  function updateContent<K extends keyof LandingPageContent>(key: K, value: LandingPageContent[K]) {
    setDraft((current) => ({ ...current, content: { ...current.content, [key]: value } }));
    setMessage("");
  }

  function updateHero<K extends keyof LandingPageHero>(key: K, value: LandingPageHero[K]) {
    setDraft((current) => ({
      ...current,
      content: { ...current.content, hero: { ...current.content.hero, [key]: value } },
    }));
    setMessage("");
  }

  function updateSeo<K extends keyof LandingPageSeo>(key: K, value: LandingPageSeo[K]) {
    setDraft((current) => ({
      ...current,
      content: { ...current.content, seo: { ...current.content.seo, [key]: value } },
    }));
    setMessage("");
  }

  function setKeywords(value: string) {
    setKeywordsText(value);
    updateSeo("focusKeywords", value.split(",").map((item) => item.trim()).filter(Boolean));
  }

  function setStructuredData(value: string) {
    setStructuredDataText(value);
    setMessage("");
    if (!value.trim()) {
      setStructuredDataError("");
      updateSeo("structuredData", null);
      return;
    }
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("Structured data must be a JSON object.");
      }
      updateSeo("structuredData", parsed as Record<string, unknown>);
      setStructuredDataError("");
    } catch (error) {
      setStructuredDataError(error instanceof Error ? error.message : "Structured data must be valid JSON.");
    }
  }

  function updateSection(id: string, next: LandingPageSection) {
    updateContent("sections", updateSectionById(draft.content.sections, id, () => next));
  }

  function moveSection(id: string, direction: -1 | 1) {
    const sections = [...draft.content.sections];
    const index = sections.findIndex((section) => section.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= sections.length) return;
    [sections[index], sections[target]] = [sections[target], sections[index]];
    updateContent("sections", sections);
  }

  function addSection() {
    updateContent("sections", [...draft.content.sections, createEmptySection(sectionType, globalThis.crypto.randomUUID())]);
  }

  async function save(publish: boolean) {
    if (structuredDataError) {
      setMessageIsError(true);
      setMessage("Fix the structured data JSON before saving.");
      return;
    }
    if (publish && !window.confirm("Publish this landing page to the public website now?")) return;
    setSaving(true);
    setMessage("");
    const result = await saveLandingPageAction(draft, updatedAt, publish, currentId);
    setSaving(false);
    setMessageIsError(!result.success);
    if (!result.success) {
      setMessage(result.error || "Could not save this landing page.");
      return;
    }
    setUpdatedAt(result.updatedAt || updatedAt);
    setPublished(publish || published);
    if (publish) setPublishedSlug(draft.slug);
    setSavedSnapshot(JSON.stringify(draft));
    setSavedKeywordsText(keywordsText);
    setSavedStructuredDataText(structuredDataText);
    if (result.id && result.id !== currentId) {
      setCurrentId(result.id);
      router.replace(`/admin/landing-pages/${result.id}`);
    }
    setMessage(publish ? "Landing page published." : "Draft saved. The public page is unchanged.");
  }

  async function unpublish() {
    if (!currentId || !updatedAt || !window.confirm("Unpublish this page? Visitors will no longer be able to access it.")) return;
    setSaving(true);
    setMessage("");
    const result = await unpublishLandingPageAction(currentId, updatedAt);
    setSaving(false);
    setMessageIsError(!result.success);
    if (!result.success) {
      setMessage(result.error || "Could not unpublish this page.");
      return;
    }
    setUpdatedAt(result.updatedAt || updatedAt);
    setPublished(false);
    setPublishedSlug(null);
    setMessage("Landing page unpublished. Its public URL now returns 404.");
  }

  async function remove() {
    if (!currentId || !updatedAt || !window.confirm("Delete this landing page and its URL redirects? This cannot be undone.")) return;
    setSaving(true);
    const result = await deleteLandingPageAction(currentId, updatedAt);
    setSaving(false);
    if (!result.success) {
      setMessageIsError(true);
      setMessage(result.error || "Could not delete this landing page.");
      return;
    }
    router.push("/admin/landing-pages");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/admin/landing-pages" className="text-sm font-bold text-[#17739C] hover:underline">← Landing Pages</Link>
          <h2 className="mt-2 text-2xl font-extrabold text-[#1A2E44]">
            {currentId ? (draft.content.title || "Edit landing page") : "Create landing page"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Draft URL: /{draft.slug || "your-page-slug"}
            {published && <span> · Published</span>}
            {dirty && <span className="font-semibold text-amber-700"> · Unsaved changes</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={canPreview ? previewUrl : "#"}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!canPreview}
            title="Open the saved draft at its public URL without publishing it"
            onClick={(event) => {
              if (!canPreview) {
                event.preventDefault();
                setMessageIsError(true);
                setMessage(currentId ? "Save your changes before opening the preview." : "Save the draft before opening the preview.");
              }
            }}
            className={`rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-[#1A2E44] ${canPreview ? "hover:bg-slate-50" : "cursor-not-allowed opacity-50"}`}
          >
            Preview
          </a>
          <button type="button" disabled={saving} onClick={() => void save(false)} className="rounded-xl border border-[#00AEEF] px-4 py-2.5 text-sm font-bold text-[#17739C] hover:bg-sky-50 disabled:opacity-50">
            Save draft
          </button>
          <button type="button" disabled={saving} onClick={() => void save(true)} className="rounded-xl bg-[#00AEEF] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#17739C] disabled:opacity-50">
            {saving ? "Saving…" : published ? "Publish changes" : "Publish"}
          </button>
        </div>
      </div>

      {databaseError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {databaseError}
          {!databaseError.toLowerCase().includes("not configured") && (
            <> Run <code>supabase-landing-pages.sql</code> in the Supabase SQL editor.</>
          )}
        </div>
      )}
      {message && (
        <div role={messageIsError ? "alert" : "status"} className={`rounded-xl p-3 text-sm ${messageIsError ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
          {message}
        </div>
      )}
      <datalist id="landing-page-media-options">
        {mediaImages.map((image) => <option key={image} value={image} />)}
      </datalist>
      <datalist id="landing-page-category-options">
        {landingPageCategories.map((category) => <option key={category} value={category} />)}
      </datalist>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-lg font-extrabold text-[#1A2E44]">SEO and content checks</h3>
        <p className="mt-1 text-sm text-slate-500">Checks help identify improvements; only page title, H1, SEO title, and meta description are required to publish.</p>
        <p className="mt-3"><span className="mr-2 text-sm font-semibold">SEO status</span><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${audit.status === "Complete" ? "bg-emerald-50 text-emerald-700" : audit.status === "Missing" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>{audit.status}</span></p>
        {(audit.missingFields.length > 0 || audit.recommendations.length > 0) && (
          <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-slate-600">
            {[...audit.missingFields, ...audit.recommendations].map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
          </ul>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="text-lg font-extrabold text-[#1A2E44]">Page details</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Page title">
                <input value={draft.content.title} onChange={(event) => updateContent("title", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Category">
                <input list="landing-page-category-options" value={draft.content.category} onChange={(event) => updateContent("category", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="URL slug" hint="Lowercase letters, numbers, and hyphens; existing website and admin routes are reserved.">
                <input value={draft.slug} onChange={(event) => setDraft((current) => ({ ...current, slug: event.target.value }))} className={fieldClass} />
              </Field>
              <Field label="Short summary">
                <textarea rows={3} value={draft.content.summary} onChange={(event) => updateContent("summary", event.target.value)} className={fieldClass} />
              </Field>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="text-lg font-extrabold text-[#1A2E44]">Hero section</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Eyebrow">
                <input value={draft.content.hero.eyebrow} onChange={(event) => updateHero("eyebrow", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="H1 heading">
                <input value={draft.content.hero.heading} onChange={(event) => updateHero("heading", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Description">
                <textarea rows={4} value={draft.content.hero.description} onChange={(event) => updateHero("description", event.target.value)} className={fieldClass} />
              </Field>
              <div className="space-y-4">
                <Field label="Hero image URL" hint="Choose an existing website image or enter a public image URL.">
                  <input list="landing-page-media-options" value={draft.content.hero.imageUrl} onChange={(event) => updateHero("imageUrl", event.target.value)} className={fieldClass} />
                </Field>
                <Field label="Hero image alt text">
                  <input value={draft.content.hero.imageAlt} onChange={(event) => updateHero("imageAlt", event.target.value)} className={fieldClass} />
                </Field>
              </div>
              <Field label="Hero button text">
                <input value={draft.content.hero.ctaText} onChange={(event) => updateHero("ctaText", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Hero button URL">
                <input value={draft.content.hero.ctaUrl} onChange={(event) => updateHero("ctaUrl", event.target.value)} className={fieldClass} />
              </Field>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div>
              <h3 className="text-lg font-extrabold text-[#1A2E44]">SEO settings</h3>
              <p className="mt-1 text-sm text-slate-500">Structured data must be a JSON object. No raw HTML is accepted in page content.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="SEO title">
                <input value={draft.content.seo.title} onChange={(event) => updateSeo("title", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Meta description">
                <textarea rows={3} value={draft.content.seo.description} onChange={(event) => updateSeo("description", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Focus keywords" hint="Separate keywords with commas.">
                <input value={keywordsText} onChange={(event) => setKeywords(event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Canonical URL" hint="Leave blank to use the page URL.">
                <input value={draft.content.seo.canonicalUrl} onChange={(event) => updateSeo("canonicalUrl", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Open Graph title">
                <input value={draft.content.seo.openGraphTitle} onChange={(event) => updateSeo("openGraphTitle", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Open Graph description">
                <textarea rows={3} value={draft.content.seo.openGraphDescription} onChange={(event) => updateSeo("openGraphDescription", event.target.value)} className={fieldClass} />
              </Field>
              <Field label="Open Graph image URL" hint="Choose a website image or leave blank to use the hero image.">
                <input list="landing-page-media-options" value={draft.content.seo.openGraphImage} onChange={(event) => updateSeo("openGraphImage", event.target.value)} className={fieldClass} />
              </Field>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-slate-700">Robots directives</legend>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={draft.content.seo.robotsIndex} onChange={(event) => updateSeo("robotsIndex", event.target.checked)} />
                  Allow search engines to index
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={draft.content.seo.robotsFollow} onChange={(event) => updateSeo("robotsFollow", event.target.checked)} />
                  Allow search engines to follow links
                </label>
              </fieldset>
            </div>
            <Field label="Structured data JSON-LD">
              <textarea rows={7} value={structuredDataText} onChange={(event) => setStructuredData(event.target.value)} className={`${fieldClass} font-mono text-xs`} />
            </Field>
            {structuredDataError && <p role="alert" className="text-sm text-rose-700">{structuredDataError}</p>}
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-[#1A2E44]">Content sections</h3>
                <p className="mt-1 text-sm text-slate-500">Add sections and reorder them to control page flow.</p>
              </div>
              <div className="flex gap-2">
                <select value={sectionType} onChange={(event) => setSectionType(event.target.value as LandingPageSection["type"])} aria-label="Section type" className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
                  {LANDING_PAGE_SECTION_TYPES.map((type) => <option key={type} value={type}>{type.replace("_", " ")}</option>)}
                </select>
                <button type="button" onClick={addSection} className="rounded-xl bg-[#1A2E44] px-4 py-2 text-sm font-bold text-white hover:bg-[#17739C]">Add section</button>
              </div>
            </div>
            <div className="space-y-4">
              {draft.content.sections.map((section, index) => (
                <SectionEditor
                  key={section.id}
                  section={section}
                  index={index}
                  total={draft.content.sections.length}
                  onChange={(next) => updateSection(section.id, next)}
                  onMove={(direction) => moveSection(section.id, direction)}
                  onRemove={() => updateContent("sections", draft.content.sections.filter((item) => item.id !== section.id))}
                />
              ))}
              {draft.content.sections.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                  No sections added. Page content is not prefilled; add only verified business information.
                </p>
              )}
            </div>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-extrabold text-[#1A2E44]">Publication</h3>
            <p className="mt-2 text-sm text-slate-600">
              {published ? "The published snapshot remains live while you edit drafts." : "This page is not public until you publish it."}
            </p>
            {published && publishedSlug && (
              <Link href={`/${publishedSlug}`} target="_blank" className="mt-3 inline-block text-sm font-bold text-[#17739C] hover:underline">
                Open published page ↗
              </Link>
            )}
            <div className="mt-4 flex flex-col gap-2">
              {published && (
                <button type="button" disabled={saving} onClick={() => void unpublish()} className="rounded-xl border border-amber-300 px-4 py-2.5 text-sm font-bold text-amber-800 hover:bg-amber-50 disabled:opacity-50">
                  Unpublish
                </button>
              )}
              {currentId && (
                <button type="button" disabled={saving} onClick={() => void remove()} className="rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                  Delete page
                </button>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-extrabold text-[#1A2E44]">Content safety</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Page copy is rendered as text, not HTML. Add only approved testimonials and confirmed pricing.
            </p>
          </div>
        </aside>
      </div>

    </div>
  );
}
