import { StockPage } from "@/components/modules/stock-suppliers";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireTenantModuleAccess({ requiredPermissions: ["inventory.read"] });
  const { id } = await params;
  return <StockPage id={id} />;
}
