import { SuppliersPage } from "@/components/modules/stock-suppliers";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireTenantModuleAccess({ requiredPermissions: ["suppliers.read"] });
  const { id } = await params;
  return <SuppliersPage id={id} />;
}
