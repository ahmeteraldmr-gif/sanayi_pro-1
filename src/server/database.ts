import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@/generated/prisma/client";
import {
  AccessError,
  assertRuntimeCapabilities,
  getRuntimeDatabaseUrl,
  isUuid,
  RUNTIME_ROLE_CHECK_SQL,
  type RuntimeCapabilities,
  type TenantSelection,
} from "./security";

const databaseGlobal = globalThis as unknown as {
  sanayiproDatabase?: PrismaClient;
};
function getDatabase() {
  if (!databaseGlobal.sanayiproDatabase) {
    const adapter = new PrismaPg(
      {
        connectionString: getRuntimeDatabaseUrl(),
        max: 5,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 10000,
      },
      { schema: "sanayipro" },
    );
    databaseGlobal.sanayiproDatabase = new PrismaClient({
      adapter,
      errorFormat: "minimal",
    });
  }
    return databaseGlobal.sanayiproDatabase;
}

const REQUIRED_SCHEMA_TABLES = [
  "organizations",
  "branches",
  "user_profiles",
  "roles",
  "permissions",
  "role_permissions",
  "organization_memberships",
  "branch_memberships",
  "platform_admins",
  "customers",
  "vehicles",
  "staff_members",
  "work_orders",
  "suppliers",
  "inventory_items",
] as const;

export type DatabaseReadinessResult =
  | { ok: true }
  | { ok: false; reason: "schema_missing"; missingTables?: string[] };

export async function probeDatabaseReadiness(): Promise<DatabaseReadinessResult> {
  const db = getDatabase();
  await db.$queryRaw`SELECT 1`;
  try {
    await db.$queryRaw`SELECT sanayipro.current_user_id()`;
    const rows = await db.$queryRaw<{ table_name: string }[]>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'sanayipro'
    `;
    const present = new Set(rows.map((row) => row.table_name));
    const missingTables = REQUIRED_SCHEMA_TABLES.filter(
      (tableName) => !present.has(tableName),
    );
    if (missingTables.length > 0) {
      return { ok: false, reason: "schema_missing", missingTables };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "schema_missing" };
  }
}

export type TenantTransaction = Prisma.TransactionClient;
export async function setTransactionTenant(
  tx: TenantTransaction,
  selection: TenantSelection | null,
) {
  await tx.$queryRaw`SELECT set_config('app.organization_id',${selection?.organizationId ?? ""},true), set_config('app.branch_id',${selection?.branchId ?? ""},true)`;
}
// Internal trusted-server entry point. userId MUST come from Supabase getUser(),
// never from a form, cookie, header or a client-supplied request body.
export async function withVerifiedIdentity<T>(
  userId: string,
  work: (tx: TenantTransaction) => Promise<T>,
) {
  if (!isUuid(userId)) throw new AccessError("UNAUTHENTICATED", 401);
  return getDatabase().$transaction(
    async (tx) => {
      const capabilities = await tx.$queryRaw<RuntimeCapabilities[]>(
        Prisma.raw(RUNTIME_ROLE_CHECK_SQL),
      );
      assertRuntimeCapabilities(capabilities[0]);
      await tx.$queryRaw`SELECT set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: "authenticated" })},true), set_config('app.organization_id','',true), set_config('app.branch_id','',true)`;
      return work(tx);
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      maxWait: 5000,
      timeout: 10000,
    },
  );
}
