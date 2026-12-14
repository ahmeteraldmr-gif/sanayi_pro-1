import { SettingsPage } from "@/components/modules/settings-help";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page() {
  await requireTenantModuleAccess({ blockTechnicians: true });
  return <SettingsPage />;
}
