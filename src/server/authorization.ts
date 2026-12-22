import "server-only";
import {
  AccessError,
  isUuid,
  type PermissionCode,
  type TenantContext,
  type TenantSelection,
} from "./security";
import {
  setTransactionTenant,
  withVerifiedIdentity,
  type TenantTransaction,
} from "./database";

async function resolveTenant(
  tx: TenantTransaction,
  userId: string,
  selection: TenantSelection,
  required: PermissionCode,
): Promise<TenantContext> {
  if (!isUuid(selection.organizationId) || !isUuid(selection.branchId))
    throw new AccessError("FORBIDDEN", 403);
  await setTransactionTenant(tx, selection);
  const permissions = await tx.$queryRaw<
    { code: string }[]
  >`SELECT code FROM sanayipro.permissions WHERE sanayipro.has_permission(code)`;
  const granted = permissions.map((item) => item.code);
  if (!granted.includes("app.access") || !granted.includes(required))
    throw new AccessError("FORBIDDEN", 403);
  const branch = await tx.branch.findFirst({
    where: {
      id: selection.branchId,
      organizationId: selection.organizationId,
      active: true,
    },
    include: { organization: true },
  });
  if (!branch) throw new AccessError("FORBIDDEN", 403);
  const [roleRows, profile] = await Promise.all([
    tx.$queryRaw<{ code: string; name: string }[]>`
      SELECT r.code, r.name
      FROM sanayipro.branch_memberships bm
      JOIN sanayipro.roles r ON r.id = bm.role_id AND r.organization_id = bm.organization_id
      WHERE bm.branch_id = ${selection.branchId}::uuid
        AND bm.organization_id = ${selection.organizationId}::uuid
        AND bm.user_id = sanayipro.current_user_id()
        AND bm.active = true
      LIMIT 1
    `,
    tx.userProfile.findFirst({
      where: { id: userId },
      select: { displayName: true },
    }),
  ]);
  const activeRole = roleRows[0] ?? { code: "member", name: "Atölye Personeli" };
  return Object.freeze({
    ...selection,
    userId,
    organizationName: branch.organization.name,
    organizationActive: branch.organization.active,
    branchName: branch.name,
    userDisplayName: profile?.displayName?.trim() || undefined,
    roleCode: activeRole.code,
    roleName: activeRole.name,
    permissions: Object.freeze(granted),
  });
}
// Private server boundary shared by proxy/DAL; identity is already verified.
export function authorizeVerifiedIdentity<T>(
  userId: string,
  selection: TenantSelection,
  required: PermissionCode,
  work: (tx: TenantTransaction, tenant: TenantContext) => Promise<T>,
) {
  return withVerifiedIdentity(userId, async (tx) =>
    work(tx, await resolveTenant(tx, userId, selection, required)),
  );
}
export function verifyPlatformAdmin(userId: string) {
  return withVerifiedIdentity(userId, async (tx) => {
    if (!isUuid(userId)) throw new AccessError("FORBIDDEN", 403);
    const rows = await tx.$queryRaw<{ user_id: string; email: string }[]>`
      SELECT user_id, email
      FROM sanayipro.platform_admins
      WHERE user_id = sanayipro.current_user_id() AND active = true
      LIMIT 1
    `;
    if (!rows[0]) throw new AccessError("FORBIDDEN", 403);
    return rows[0];
  });
}

export async function listPlatformOrganizations(userId: string) {
  return withVerifiedIdentity(userId, async (tx) => {
    if (!isUuid(userId)) throw new AccessError("FORBIDDEN", 403);
    const admin = await tx.$queryRaw<{ user_id: string; email: string }[]>`
      SELECT user_id, email
      FROM sanayipro.platform_admins
      WHERE user_id = sanayipro.current_user_id() AND active = true
      LIMIT 1
    `;
    if (!admin[0]) throw new AccessError("FORBIDDEN", 403);

    const orgs = await tx.organization.findMany({
      include: {
        branches: {
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return orgs.map((org) => {
      const startIso = org.createdAt.toISOString();
      const endIso = new Date(org.createdAt.getTime() + 14 * 86_400_000).toISOString();
      const firstBranch = org.branches[0]?.name || "Merkez Şube";
      return {
        id: org.id,
        organizationId: org.id,
        name: org.name,
        ownerName: "Yetkili Kayıt",
        phone: "—",
        email: "",
        address: "",
        city: firstBranch,
        district: `${org.branches.length} Şube`,
        packageId: "pkg-trial",
        packageName: "14 Günlük Deneme / Standart",
        startDate: startIso.slice(0, 10),
        endDate: endIso.slice(0, 10),
        isSuspended: !org.active,
        loginEmail: "",
        createdAt: startIso.slice(0, 10),
        paymentPending: false,
      };
    });
  });
}
export async function tenantChoicesForVerifiedIdentity(userId: string) {
  return withVerifiedIdentity(userId, async (tx) => {
    const candidates = await tx.branch.findMany({
      where: { active: true },
      include: { organization: true },
      orderBy: [{ organizationId: "asc" }, { name: "asc" }],
      take: 100,
    });
    const choices: TenantContext[] = [];
    for (const branch of candidates) {
      try {
        choices.push(
          await resolveTenant(
            tx,
            userId,
            { organizationId: branch.organizationId, branchId: branch.id },
            "app.access",
          ),
        );
      } catch (error) {
        if (!(error instanceof AccessError && error.code === "FORBIDDEN"))
          throw error;
      }
    }
    return choices;
  });
}
