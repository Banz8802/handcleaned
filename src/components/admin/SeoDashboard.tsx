"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { getSeoDefaults, type SeoPageDefinition, type PageSeoRecord } from "@/lib/seo/pageSeo";
import {
  evaluateSeoRecord,
  type PublicationStatus,
  type SeoAudit,
  type SeoStatus,
} from "@/lib/seo/seoAudit";

type DashboardPage = {
  definition: SeoPageDefinition;
  record: PageSeoRecord | null;
};

function SeoStatusPill({ status }: { status: SeoStatus }) {
  const styles = status === "Complete"
    ? "bg-emerald-50 text-emerald-700"
    : status === "Missing"
      ? "bg-rose-50 text-rose-700"
      : "bg-amber-50 text-amber-800";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${styles}`}>{status}</span>;
}

function PublicationStatusPill({ status }: { status: PublicationStatus }) {
  const styles = status === "Published"
    ? "bg-sky-50 text-sky-700"
    : status === "Draft Changes"
      ? "bg-violet-50 text-violet-700"
      : "bg-slate-100 text-slate-600";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${styles}`}>{status}</span>;
}

function AuditNotes({ audit, heading }: { audit: SeoAudit; heading: string }) {
  return (
    <div>
      <p className="font-semibold text-slate-600">{heading}</p>
      {audit.status === "Complete" ? (
        <p className="mt-1 text-slate-500">Configured SEO checks pass.</p>
      ) : (
        <ul className="mt-1 list-inside list-disc space-y-1 text-slate-600">
          {audit.missingFields.map((field) => <li key={field}>{field}</li>)}
          {audit.recommendations.map((recommendation) => <li key={recommendation}>{recommendation}</li>)}
        </ul>
      )}
    </div>
  );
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
  const [seoFilter, setSeoFilter] = useState("All statuses");
  const [publicationFilter, setPublicationFilter] = useState("All publication statuses");

  const rows = useMemo(() => pages.map(({ definition, record }) => {
    const defaults = getSeoDefaults(definition);
    const evaluation = evaluateSeoRecord(record, defaults, definition);
    return {
      definition,
      record,
      evaluation,
    };
  }), [pages]);

  const stats = {
    total: rows.length,
    complete: rows.filter((row) => row.evaluation.seoStatus === "Complete").length,
    missing: rows.filter((row) => row.evaluation.seoStatus === "Missing").length,
    improvement: rows.filter((row) => row.evaluation.seoStatus === "Needs Improvement").length,
  };

  const visibleRows = rows.filter((row) => {
    const data = row.evaluation.auditedData;
    const draft = row.record || getSeoDefaults(row.definition);
    const matchesText = `${row.definition.name} ${row.definition.path} ${data.seo_title} ${draft.seo_title} ${data.focus_keywords.join(" ")}`
      .toLowerCase()
      .includes(query.toLowerCase());
    const matchesSeoFilter = seoFilter === "All statuses" || seoFilter === row.evaluation.seoStatus;
    const matchesPublicationFilter =
      publicationFilter === "All publication statuses" ||
      publicationFilter === row.evaluation.publicationStatus;
    return matchesText && matchesSeoFilter && matchesPublicationFilter;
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
            <p className="mt-1 text-sm text-slate-500">
              SEO status evaluates published settings when available; publication status tracks saved draft changes.
              Checks cover configured SEO data, not the rendered website.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search pages or keywords"
              aria-label="Search website pages"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/15"
            />
            <select
              value={seoFilter}
              onChange={(event) => setSeoFilter(event.target.value)}
              aria-label="Filter pages by SEO status"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00AEEF]"
            >
              {["All statuses", "Complete", "Missing", "Needs Improvement"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <select
              value={publicationFilter}
              onChange={(event) => setPublicationFilter(event.target.value)}
              aria-label="Filter pages by publication status"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00AEEF]"
            >
              {["All publication statuses", "Published", "Draft Changes", "Not Published"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1450px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-bold">Page</th>
                <th className="px-5 py-3 font-bold">SEO title</th>
                <th className="px-5 py-3 font-bold">Meta description</th>
                <th className="px-5 py-3 font-bold">Focus keywords</th>
                <th className="px-5 py-3 font-bold">SEO status</th>
                <th className="px-5 py-3 font-bold">Publication status</th>
                <th className="px-5 py-3 font-bold">Robots</th>
                <th className="px-5 py-3 font-bold">Fields to review</th>
                <th className="px-5 py-3 font-bold">Last updated</th>
                <th className="px-5 py-3 font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.map(({ definition, record, evaluation }) => {
                const {
                  auditedData,
                  audit,
                  seoStatus,
                  publicationStatus,
                  changedFields,
                  draftAudit,
                } = evaluation;
                return (
                  <tr key={definition.slug} className="align-top hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-bold text-[#1A2E44]">{definition.name}</p>
                      <p className="mt-1 text-xs text-slate-500">{definition.path}</p>
                    </td>
                    <td className="max-w-[240px] px-5 py-4 text-slate-700">{auditedData.seo_title || "Not set"}</td>
                    <td className="max-w-[300px] px-5 py-4 text-slate-700">
                      {auditedData.meta_description || "Not set"}
                    </td>
                    <td className="max-w-[180px] px-5 py-4 text-slate-600">
                      {auditedData.focus_keywords.length ? auditedData.focus_keywords.join(", ") : "None"}
                    </td>
                    <td className="px-5 py-4">
                      <SeoStatusPill status={seoStatus} />
                    </td>
                    <td className="px-5 py-4">
                      <PublicationStatusPill status={publicationStatus} />
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      <p>{auditedData.robots_index ? "Index" : "Noindex"}</p>
                      <p className="mt-1">{auditedData.robots_follow ? "Follow" : "Nofollow"}</p>
                    </td>
                    <td className="max-w-[380px] px-5 py-4 text-xs leading-relaxed">
                      <AuditNotes
                        audit={audit}
                        heading={publicationStatus === "Not Published" ? "Draft settings" : "Published snapshot"}
                      />
                      {draftAudit && (
                        <div className="mt-3 border-t border-slate-100 pt-3">
                          <p className="font-semibold text-violet-700">
                            Draft differs in: {changedFields.join(", ")}.
                          </p>
                          <div className="mt-2">
                            <AuditNotes audit={draftAudit} heading="Draft review" />
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {record?.updated_at ? new Date(record.updated_at).toLocaleDateString() : "Not saved"}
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
                );
              })}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">No pages match your search.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
