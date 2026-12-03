"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { getSeoDefaults, type SeoPageDefinition, type PageSeoRecord } from "@/lib/seo/pageSeo";

type DashboardPage = {
  definition: SeoPageDefinition;
  record: PageSeoRecord | null;
};

function getStatus(record: PageSeoRecord | null, defaults: ReturnType<typeof getSeoDefaults>) {
  const data = record || defaults;
  const missing = !record || !data.seo_title.trim() || !data.meta_description.trim() ||
    !data.h1_heading.trim() || data.focus_keywords.length === 0 || !data.canonical_url.trim() ||
    !data.og_title.trim() || !data.og_description.trim() || !data.og_image.trim() ||
    !Object.values(data.h2_headings).length || Object.values(data.h2_headings).some((heading) => !heading.trim());
  if (missing) return "Missing";

  if (data.seo_title.length < 30 || data.seo_title.length > 60 ||
    data.meta_description.length < 70 || data.meta_description.length > 160) {
    return "Needs Improvement";
  }
  return "Complete";
}

function StatusPill({ status }: { status: string }) {
  const styles = status === "Complete"
    ? "bg-emerald-50 text-emerald-700"
    : status === "Missing"
      ? "bg-rose-50 text-rose-700"
      : "bg-amber-50 text-amber-800";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${styles}`}>{status}</span>;
}

export function SeoDashboard({
  pages,
  databaseError,
}: {
  pages: DashboardPage[];
  databaseError?: string;
}) {
  const pathname = usePathname();
  const base = pathname.startsWith("/seo") ? "/seo" : "/admin/seo";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All pages");

  const rows = useMemo(() => pages.map(({ definition, record }) => {
    const defaults = getSeoDefaults(definition);
    const data = record || defaults;
    return {
      definition,
      record,
      data,
      status: getStatus(record, defaults),
      metaStatus: data.meta_description.trim() ? "Set" : "Missing",
    };
  }), [pages]);

  const stats = {
    total: rows.length,
    complete: rows.filter((row) => row.status === "Complete").length,
    missing: rows.filter((row) => row.status === "Missing").length,
    improvement: rows.filter((row) => row.status === "Needs Improvement").length,
  };

  const visibleRows = rows.filter((row) => {
    const matchesText = `${row.definition.name} ${row.definition.path} ${row.data.seo_title} ${row.data.focus_keywords.join(" ")}`
      .toLowerCase()
      .includes(query.toLowerCase());
    const matchesFilter = filter === "All pages" ||
      (filter === "Complete" && row.status === "Complete") ||
      (filter === "Missing" && row.status === "Missing") ||
      (filter === "Needs Improvement" && row.status === "Needs Improvement") ||
      (filter === "Published" && Boolean(row.record?.is_published));
    return matchesText && matchesFilter;
  });

  const statCards = [
    { label: "Total website pages", value: stats.total, tone: "text-[#1A2E44]" },
    { label: "Complete settings", value: stats.complete, tone: "text-emerald-700" },
    { label: "Missing settings", value: stats.missing, tone: "text-rose-700" },
    { label: "Needs improvement", value: stats.improvement, tone: "text-amber-700" },
  ];

  return (
    <div className="space-y-6">
      {databaseError && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {databaseError} Run <code>supabase-page-seo.sql</code> in the Supabase SQL editor before saving.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">{card.label}</p>
            <p className={`mt-2 text-3xl font-extrabold ${card.tone}`}>{card.value}</p>
          </div>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-lg font-extrabold text-[#1A2E44]">Website pages</h2>
            <p className="mt-1 text-sm text-slate-500">Review page metadata and manage published content.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search pages or keywords"
              aria-label="Search website pages"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
            />
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              aria-label="Filter pages by SEO status"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00AEEF]"
            >
              {["All pages", "Complete", "Missing", "Needs Improvement", "Published"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-bold">Page</th>
                <th className="px-5 py-3 font-bold">SEO title</th>
                <th className="px-5 py-3 font-bold">Meta description</th>
                <th className="px-5 py-3 font-bold">Focus keywords</th>
                <th className="px-5 py-3 font-bold">Status</th>
                <th className="px-5 py-3 font-bold">Last updated</th>
                <th className="px-5 py-3 font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.map(({ definition, record, data, status, metaStatus }) => (
                <tr key={definition.slug} className="align-top hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <p className="font-bold text-[#1A2E44]">{definition.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{definition.path}</p>
                  </td>
                  <td className="max-w-[240px] px-5 py-4 text-slate-700">{data.seo_title || "Not set"}</td>
                  <td className="px-5 py-4">
                    <span className={metaStatus === "Set" ? "text-emerald-700" : "text-rose-700"}>{metaStatus}</span>
                  </td>
                  <td className="max-w-[180px] px-5 py-4 text-slate-600">
                    {data.focus_keywords.length ? data.focus_keywords.join(", ") : "None"}
                  </td>
                  <td className="px-5 py-4"><StatusPill status={status} /></td>
                  <td className="px-5 py-4 text-slate-600">
                    {record?.updated_at ? new Date(record.updated_at).toLocaleDateString() : "Not saved"}
                    <p className="mt-1 text-xs text-slate-400">{record?.is_published ? "Published" : "Draft only"}</p>
                  </td>
                  <td className="px-5 py-4">
                    <Link
                      href={`${base}/${definition.slug}`}
                      className="inline-flex rounded-lg bg-[#00AEEF] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#17739C]"
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">No pages match your search.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
