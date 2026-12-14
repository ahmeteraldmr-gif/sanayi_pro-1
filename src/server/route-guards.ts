import "server-only";

import { redirect } from "next/navigation";
import { backendConfigured } from "@/server/security";
import { readLocalSession } from "./local-auth";
import { getTenantContext } from "./tenant";
import { canAccessModuleWithRole } from "./role-check";

export async function requireTenantModuleAccess(options: {
  requiredPermissions?: readonly string[];
  blockTechnicians?: boolean;
  redirectTo?: string;
} = {}): Promise<void> {
  const target = options.redirectTo ?? "/app";
  const localSession = await readLocalSession();

  if (localSession) {
    if (
      !canAccessModuleWithRole({
        roleName: localSession.role,
        blockTechnicians: options.blockTechnicians ?? true,
        requiredPermissions: options.requiredPermissions,
      })
    ) {
      redirect(target);
    }
    return;
  }

  if (!backendConfigured()) {
    return;
  }

  try {
    const tenant = await getTenantContext();
    if (
      !canAccessModuleWithRole({
        roleName: tenant.roleName,
        roleCode: tenant.roleCode,
        permissions: tenant.permissions,
        blockTechnicians: options.blockTechnicians ?? true,
        requiredPermissions: options.requiredPermissions,
      })
    ) {
      redirect(target);
    }
  } catch {
    redirect("/login");
  }
}
