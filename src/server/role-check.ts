export function isTechnicianRole(
  roleName?: string | null,
  roleCode?: string | null,
): boolean {
  const code = (roleCode ?? "").trim().toLowerCase();
  if (code === "technician" || code === "usta" || code === "mechanic") {
    return true;
  }
  const normalized = (roleName ?? "").trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === "atölye ustası" ||
    normalized.includes("usta") ||
    normalized.includes("teknisyen") ||
    normalized.includes("technician")
  );
}

export function canAccessModuleWithRole(input: {
  roleName?: string | null;
  roleCode?: string | null;
  permissions?: readonly string[] | null;
  requiredPermissions?: readonly string[];
  blockTechnicians?: boolean;
}): boolean {
  const blockTechnicians = input.blockTechnicians ?? true;
  if (blockTechnicians && isTechnicianRole(input.roleName, input.roleCode)) {
    return false;
  }

  const required = input.requiredPermissions ?? [];
  if (required.length > 0 && Array.isArray(input.permissions)) {
    return required.every((perm) => input.permissions!.includes(perm));
  }

  return true;
}
