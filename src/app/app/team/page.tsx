import { TeamPage } from "@/components/modules/team-calendar";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page() {
  await requireTenantModuleAccess({ requiredPermissions: ["team.read"] });
  return <TeamPage />;
}
