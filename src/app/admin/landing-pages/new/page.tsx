import { LandingPageEditor } from "@/components/admin/LandingPageEditor";
import { createEmptyLandingPage } from "@/lib/landing-pages/landingPages";
import { requireAdminSession } from "@/services/adminAuthService";
import { getAvailableMediaAssets } from "@/services/adminContentService";
import { getAdminLandingPageRecords } from "@/services/landingPageService";

export const dynamic = "force-dynamic";

export default async function NewLandingPagePage() {
  await requireAdminSession();
  const { error: databaseError } = await getAdminLandingPageRecords();
  return (
    <LandingPageEditor
      initialDraft={createEmptyLandingPage()}
      initialUpdatedAt={null}
      isPublished={false}
      initialPublishedSlug={null}
      mediaImages={getAvailableMediaAssets().images}
      databaseError={databaseError}
    />
  );
}
