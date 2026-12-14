import { TeamPage } from "@/components/modules/team-calendar";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireTenantModuleAccess({ requiredPermissions: ["team.read"] });
  const { id } = await params;
  return <TeamPage id={id} />;
}
