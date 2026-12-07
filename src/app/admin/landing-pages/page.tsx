import { LandingPageDashboard } from "@/components/admin/LandingPageDashboard";
import { requireAdminSession } from "@/services/adminAuthService";
import { getAdminLandingPageRecords } from "@/services/landingPageService";

export const dynamic = "force-dynamic";

export default async function AdminLandingPagesPage() {
  await requireAdminSession();
  const { data, error } = await getAdminLandingPageRecords();
  return <LandingPageDashboard pages={data} databaseError={error} />;
}
