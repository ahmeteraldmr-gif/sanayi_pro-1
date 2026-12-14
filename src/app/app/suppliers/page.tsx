import { redirect } from "next/navigation";
import { requireTenantModuleAccess } from "@/server/route-guards";

export default async function Page() {
  await requireTenantModuleAccess({ requiredPermissions: ["suppliers.read"] });
  redirect("/app/stock?tab=suppliers");
}
