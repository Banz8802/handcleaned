"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { savePageSeoAction } from "@/app/actions/pageSeoActions";
import type { PageSeoContent, SeoPageDefinition } from "@/lib/seo/pageSeo";
import { auditSeoContent } from "@/lib/seo/seoAudit";

type CheckStatus = "Good" | "Needs Improvement" | "Missing";

function CheckRow({ label, status, guidance }: { label: string; status: CheckStatus; guidance?: string }) {
  const styles = status === "Good"
    ? "bg-emerald-50 text-emerald-700"
    : status === "Missing"
      ? "bg-rose-50 text-rose-700"
      : "bg-amber-50 text-amber-800";
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-3 last:border-0">
      <div>
        <p className="text-sm font-semibold text-slate-700">{label}</p>
        {guidance && <p className="mt-1 text-xs text-slate-500">{guidance}</p>}
      </div>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${styles}`}>{status}</span>
    </div>
  );
}

function CharacterCount({ value, recommended }: { value: string; recommended: string }) {
  return <p className="mt-1.5 text-xs text-slate-500">{value.trim().length} characters · recommended range: {recommended}</p>;
}

export function PageSeoEditor({
  definition,
  initialData,
  initialUpdatedAt,
  isPublished,
  mediaImages,
  databaseError,
}: {
  definition: SeoPageDefinition;
  initialData: PageSeoContent;
  initialUpdatedAt: string | null;
  isPublished: boolean;
  mediaImages: string[];
  databaseError?: string;
}) {
  const pathname = usePathname();
  const base = pathname.startsWith("/seo") ? "/seo" : "/admin/seo";
  const [data, setData] = useState(initialData);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [published, setPublished] = useState(isPublished);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const analysis = useMemo(() => {
    const audit = auditSeoContent(data, definition);
    const hasMissingField = (field: string) => audit.missingFields.some((finding) => finding.startsWith(field));
    const hasRecommendation = (field: string) => audit.recommendations.some((finding) => finding.startsWith(field));
    const getFieldStatus = (field: string, recommendation?: string): CheckStatus =>
      hasMissingField(field)
        ? "Missing"
        : recommendation && hasRecommendation(recommendation)
          ? "Needs Improvement"
          : "Good";
    const checks: Array<{ label: string; status: CheckStatus; guidance?: string }> = [
      { label: "SEO title", status: getFieldStatus("SEO title is required.") },
      { label: "Meta description", status: getFieldStatus("Meta description is required.") },
      { label: "Managed H1 value", status: getFieldStatus("H1 heading is required.") },
      {
        label: "Focus keywords",
        status: hasMissingField("At least one focus keyword") ? "Missing" : "Good",
      },
      {
        label: "Canonical URL",
        status: getFieldStatus("Canonical URL"),
        guidance: "Must be a valid absolute HTTP(S) URL.",
      },
      {
        label: "H2 headings",
        status: hasMissingField("H2 heading") ? "Missing" : "Good",
        guidance: "No H2 is required; configured H2 values must not be blank.",
      },
      {
        label: "Open Graph title",
        status: hasMissingField("Open Graph title") ? "Missing" : "Good",
        guidance: data.og_title.trim() ? undefined : "Falls back to the SEO title.",
      },
      {
        label: "Open Graph description",
        status: hasMissingField("Open Graph description") ? "Missing" : "Good",
        guidance: data.og_description.trim() ? undefined : "Falls back to the meta description.",
      },
      {
        label: "Open Graph image",
        status: getFieldStatus("Open Graph image"),
        guidance: "Provide an absolute HTTP(S) URL or a site-relative image path.",
      },
      {
        label: "Robots directives",
        status: "Good",
        guidance: `${data.robots_index ? "Index" : "Noindex"} · ${data.robots_follow ? "Follow" : "Nofollow"}`,
      },
      {
        label: "SEO title length",
        status: getFieldStatus("SEO title is required.", "SEO title is"),
        guidance: "A common recommendation is around 30–60 characters.",
      },
      {
        label: "Meta description length",
        status: getFieldStatus("Meta description is required.", "Meta description is"),
        guidance: "A common recommendation is around 70–160 characters.",
      },
    ];
    return checks;
  }, [data, definition]);

  function update<K extends keyof PageSeoContent>(key: K, value: PageSeoContent[K]) {
    setData((current) => ({ ...current, [key]: value }));
    setMessage("");
  }

  async function save(publish: boolean) {
    if (publish && !window.confirm("Publish these SEO settings to the public website now?")) {
      return;
    }

    setSaving(true);
    setMessage("");
    const result = await savePageSeoAction(definition.slug, data, updatedAt, publish);
    setSaving(false);
    setMessageIsError(!result.success);
    if (!result.success) {
      setMessage(result.error || "Could not save SEO settings.");
      return;
    }

    setUpdatedAt(result.updatedAt || updatedAt);
    if (publish) setPublished(true);
    setMessage(publish ? "Changes published to the public website." : "Draft saved. The public website is unchanged.");
  }

  const keywordText = data.focus_keywords.join(", ");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link href={base} className="text-sm font-bold text-[#17739C] hover:underline">← SEO Management</Link>
          <h2 className="mt-2 text-2xl font-extrabold text-[#1A2E44]">{definition.name}</h2>
          <p className="mt-1 text-sm text-slate-500">{definition.path}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen((open) => !open)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-[#1A2E44] hover:bg-slate-50"
          >
            {previewOpen ? "Hide Preview" : "Preview Changes"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(false)}
            className="rounded-xl border border-[#00AEEF] px-4 py-2.5 text-sm font-bold text-[#17739C] hover:bg-sky-50 disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(true)}
            className="rounded-xl bg-[#00AEEF] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#17739C] disabled:opacity-50"
          >
            {saving ? "Saving…" : published ? "Publish Changes" : "Publish"}
          </button>
        </div>
      </div>

      {databaseError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {databaseError} Run <code>supabase-page-seo.sql</code> in Supabase before saving.
        </div>
      )}

      {message && (
        <div
          role={messageIsError ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            messageIsError
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {message}
        </div>
      )}

      {previewOpen && (
        <section className="rounded-2xl border border-[#00AEEF]/30 bg-white p-5 shadow-sm" aria-label="Page content preview">
          <p className="text-xs font-bold uppercase tracking-wider text-[#17739C]">Heading preview</p>
          <h3 className="mt-2 text-2xl font-extrabold text-[#1A2E44]">{data.h1_heading || "No H1 heading entered"}</h3>
          {definition.h2.map((heading) => (
            <p key={heading.id} className="mt-3 font-semibold text-slate-700">
              {data.h2_headings[heading.id] || heading.defaultText}
            </p>
          ))}
          <p className="mt-4 text-xs text-slate-500">This preview shows managed headings only; page styling and layout are unchanged.</p>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.9fr)]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="text-lg font-extrabold text-[#1A2E44]">Basic SEO</h3>
            <div className="mt-5 space-y-5">
              <label className="block">
                <span className="text-sm font-bold text-slate-700">SEO Title</span>
                <input
                  value={data.seo_title}
                  onChange={(event) => update("seo_title", event.target.value)}
                  maxLength={160}
                  className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
                />
                <CharacterCount value={data.seo_title} recommended="30–60" />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Meta Description</span>
                <textarea
                  value={data.meta_description}
                  onChange={(event) => update("meta_description", event.target.value)}
                  rows={4}
                  maxLength={500}
                  className="mt-2 w-full resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
                />
                <CharacterCount value={data.meta_description} recommended="70–160" />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Focus Keywords</span>
                <textarea
                  value={keywordText}
                  onChange={(event) => update(
                    "focus_keywords",
                    event.target.value.split(/[,\n]/).map((keyword) => keyword.trim()).filter(Boolean).slice(0, 20)
                  )}
                  rows={2}
                  placeholder="Add keywords separated by commas"
                  className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
                />
                <p className="mt-1.5 text-xs text-slate-500">Separate up to 20 keywords with commas.</p>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Canonical URL</span>
                <input
                  type="url"
                  value={data.canonical_url}
                  onChange={(event) => update("canonical_url", event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ["robots_index", "Allow search engines to index this page"],
                  ["robots_follow", "Allow search engines to follow links"],
                ] as const).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={data[field]}
                      onChange={(event) => update(field, event.target.checked)}
                      className="h-4 w-4 accent-[#00AEEF]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="text-lg font-extrabold text-[#1A2E44]">Heading Management</h3>
            <p className="mt-1 text-sm text-slate-500">These fields update the visible page headings when published. Styling and layout are preserved.</p>
            <label className="mt-5 block">
              <span className="text-sm font-bold text-slate-700">H1 Heading</span>
              <textarea
                value={data.h1_heading}
                onChange={(event) => update("h1_heading", event.target.value)}
                maxLength={300}
                rows={2}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
              />
            </label>
            <div className="mt-5 space-y-4">
              {definition.h2.map((heading, index) => (
                <label key={heading.id} className="block">
                  <span className="text-sm font-bold text-slate-700">H2 Heading {index + 1} · {heading.label}</span>
                  <textarea
                    value={data.h2_headings[heading.id] ?? ""}
                    onChange={(event) => update("h2_headings", { ...data.h2_headings, [heading.id]: event.target.value })}
                    maxLength={300}
                    rows={2}
                    className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="text-lg font-extrabold text-[#1A2E44]">Social Sharing / Open Graph</h3>
            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Open Graph Title</span>
                <input
                  value={data.og_title}
                  onChange={(event) => update("og_title", event.target.value)}
                  maxLength={160}
                  className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Open Graph Description</span>
                <textarea
                  value={data.og_description}
                  onChange={(event) => update("og_description", event.target.value)}
                  rows={3}
                  maxLength={500}
                  className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Open Graph Image</span>
                <input
                  value={data.og_image}
                  onChange={(event) => update("og_image", event.target.value)}
                  list="seo-media-options"
                  placeholder="Paste an image URL or choose a public media file"
                  className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#00AEEF]"
                />
                <datalist id="seo-media-options">
                  {mediaImages.map((image) => <option key={image} value={image} />)}
                </datalist>
                <p className="mt-1.5 text-xs text-slate-500">Choose an existing website image or enter a public http(s) image URL.</p>
              </label>
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-lg font-extrabold text-[#1A2E44]">Google Search Preview</h3>
            <div className="mt-4 rounded-xl border border-slate-200 p-4">
              <p className="truncate text-sm text-[#188038]">{data.canonical_url || "Page URL"}</p>
              <p className="mt-1 line-clamp-2 text-xl leading-snug text-[#1a0dab]">{data.seo_title || "Add an SEO title"}</p>
              <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-[#4d5156]">
                {data.meta_description || "Add a meta description to preview the search snippet."}
              </p>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">Character ranges are guidance only; search engines may choose different text or display lengths.</p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold text-[#1A2E44]">Content Checklist</h3>
              <span className="text-xs font-semibold text-slate-500">Not a search ranking score</span>
            </div>
            <div className="mt-2">
              {analysis.map((check) => <CheckRow key={check.label} {...check} />)}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              This checklist reviews configured values only; it does not inspect rendered page content.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-lg font-extrabold text-[#1A2E44]">Publishing</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {published
                ? "This page has published SEO settings. Saving a draft will not change the live version."
                : "This page has no published SEO settings yet. Drafts are private to the CRM."}
            </p>
            {updatedAt && <p className="mt-3 text-xs text-slate-500">Last saved {new Date(updatedAt).toLocaleString()}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
