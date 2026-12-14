import { StockPage } from "@/components/modules/stock-suppliers";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireTenantModuleAccess({ requiredPermissions: ["inventory.read"] });
  const { tab } = await searchParams;
  return <StockPage initialTab={tab as "parts" | "movements" | "suppliers"} />;
}
