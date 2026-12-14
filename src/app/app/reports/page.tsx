import { ReportsPage } from "@/components/modules/finance-reports";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page() {
  await requireTenantModuleAccess({ requiredPermissions: ["finance.read"] });
  return <ReportsPage />;
}
