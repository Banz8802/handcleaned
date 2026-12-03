import { SeoDashboard } from "@/components/admin/SeoDashboard";
import { requireAdminSession } from "@/services/adminAuthService";
import { getAdminPageSeoDashboard } from "@/services/pageSeoService";

export const dynamic = "force-dynamic";

export default async function AdminSeoPage() {
  await requireAdminSession();
  const { pages, error } = await getAdminPageSeoDashboard();
  return <SeoDashboard pages={pages} databaseError={error} />;
}
