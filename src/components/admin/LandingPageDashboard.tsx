"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { duplicateLandingPageAction } from "@/app/actions/landingPageActions";
import {
  auditLandingPage,
  getLandingPagePublicationStatus,
  type LandingPageRecord,
} from "@/lib/landing-pages/landingPages";

function StatusPill({ status, kind }: { status: string; kind: "seo" | "publication" }) {
  const classes = kind === "seo"
    ? status === "Complete"
      ? "bg-emerald-50 text-emerald-700"
      : status === "Missing"
        ? "bg-rose-50 text-rose-700"
        : "bg-amber-50 text-amber-800"
    : status === "Published"
      ? "bg-sky-50 text-sky-700"
      : status === "Draft Changes"
        ? "bg-violet-50 text-violet-700"
        : "bg-slate-100 text-slate-600";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${classes}`}>{status}</span>;
}

export function LandingPageDashboard({
  pages,
  databaseError,
}: {
  pages: LandingPageRecord[];
  databaseError?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [publicationFilter, setPublicationFilter] = useState("All statuses");
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);

  const rows = useMemo(() => pages.map((record) => ({
    record,
    audit: auditLandingPage(record.draft_data),
    publication: getLandingPagePublicationStatus(record),
  })), [pages]);
  const filtered = rows.filter(({ record, publication }) => {
    const matchesText = `${record.draft_data.content.title} ${record.slug} ${record.draft_data.content.category}`
      .toLowerCase()
      .includes(query.toLowerCase());
    return matchesText && (publicationFilter === "All statuses" || publicationFilter === publication);
  });

  async function duplicate(id: string) {
    setDuplicateId(id);
    setMessage("");
    const result = await duplicateLandingPageAction(id);
    setDuplicateId(null);
    if (!result.success || !result.id) {
      setMessageIsError(true);
      setMessage(result.error || "Could not duplicate this page.");
      return;
    }
    router.push(`/admin/landing-pages/${result.id}`);
  }

  return (
    <div className="space-y-6">
      {databaseError && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {databaseError}
          {!databaseError.toLowerCase().includes("not configured") && (
            <> Run <code>supabase-landing-pages.sql</code> in the Supabase SQL editor before saving.</>
          )}
        </div>
      )}
      {message && (
        <p role={messageIsError ? "alert" : "status"} className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          {message}
        </p>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-lg font-extrabold text-[#1A2E44]">Landing pages</h2>
            <p className="mt-1 text-sm text-slate-500">
              Draft edits do not change public pages until you publish them.
            </p>
          </div>
          <Link
            href="/admin/landing-pages/new"
            className="inline-flex items-center justify-center rounded-xl bg-[#00AEEF] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#17739C]"
          >
            Create landing page
          </Link>
        </div>

        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 sm:p-5">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search title, slug, or category"
            aria-label="Search landing pages"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00AEEF]"
          />
          <select
            value={publicationFilter}
            onChange={(event) => setPublicationFilter(event.target.value)}
            aria-label="Filter by publication status"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00AEEF]"
          >
            {["All statuses", "Draft", "Published", "Draft Changes"].map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-bold">Page</th>
                <th className="px-5 py-3 font-bold">SEO status</th>
                <th className="px-5 py-3 font-bold">Publication</th>
                <th className="px-5 py-3 font-bold">Updated</th>
                <th className="px-5 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(({ record, audit, publication }) => (
                <tr key={record.id} className="align-top hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <p className="font-bold text-[#1A2E44]">{record.draft_data.content.title || "Untitled landing page"}</p>
                    <p className="mt-1 text-xs text-slate-500">/{record.slug}</p>
                    {record.draft_data.content.category && (
                      <p className="mt-1 text-xs text-slate-500">{record.draft_data.content.category}</p>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <StatusPill status={audit.status} kind="seo" />
                    {audit.missingFields.length + audit.recommendations.length > 0 && (
                      <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-500">
                        {[...audit.missingFields, ...audit.recommendations].slice(0, 3).join(" ")}
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-4"><StatusPill status={publication} kind="publication" /></td>
                  <td className="px-5 py-4 text-slate-600">{record.updated_at.slice(0, 10)}</td>
                  <td className="px-5 py-4">
                    <div className="flex gap-2">
                      <Link
                        href={`/admin/landing-pages/${record.id}`}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-[#17739C] hover:bg-sky-50"
                      >
                        Edit
                      </Link>
                      <button
                        type="button"
                        disabled={duplicateId === record.id}
                        onClick={() => void duplicate(record.id)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {duplicateId === record.id ? "Duplicating…" : "Duplicate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    {pages.length ? "No landing pages match these filters." : "No landing pages yet. Create one when you are ready."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
