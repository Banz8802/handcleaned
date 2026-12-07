import Link from "next/link";
import { notFound } from "next/navigation";
import { LandingPageEditor } from "@/components/admin/LandingPageEditor";
import { requireAdminSession } from "@/services/adminAuthService";
import { getAdminLandingPageRecord } from "@/services/landingPageService";
import { getAvailableMediaAssets } from "@/services/adminContentService";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditLandingPagePage({ params }: Props) {
  await requireAdminSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data, error } = await getAdminLandingPageRecord(id);
  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
        {error} <Link href="/admin/landing-pages" className="font-bold underline">Return to Landing Pages</Link>
      </div>
    );
  }
  if (!data) notFound();

  return (
    <LandingPageEditor
      initialDraft={data.draft_data}
      initialUpdatedAt={data.updated_at}
      pageId={data.id}
      isPublished={Boolean(data.published_slug && data.published_data)}
      initialPublishedSlug={data.published_slug}
      mediaImages={getAvailableMediaAssets().images}
    />
  );
}
