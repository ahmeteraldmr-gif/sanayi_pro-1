import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { CRAFTSMAN_BRANCHES } from "../../src/lib/branch-profiles";
import {
  calculateBusinessStatus,
  calculateRemainingDays,
  INITIAL_BUSINESSES,
  INITIAL_EXTENSION_LOGS,
  INITIAL_PLATFORM_PAYMENTS,
} from "../../src/lib/super-admin-data";
import {
  provisionOwner,
  type SqlClient,
} from "../../src/server/onboarding-core";
import {
  getBackendConfigDiagnostics,
  isRealBackendRequired,
} from "../../src/server/security";
import {
  addWorkOrderLabor,
  addWorkOrderNote,
  createCustomer,
  createVehicle,
  createWorkOrder,
  type OperationalActor,
  type OperationalSqlClient,
} from "../../src/server/operations-core";

const id = (value: number) =>
  `00000000-0000-0000-0000-${String(value).padStart(12, "0")}`;

function txAsOperationalClient(tx: Transaction): OperationalSqlClient {
  return {
    async query<R = Record<string, unknown>>(text: string, values: unknown[] = []) {
      const res = await tx.query<R>(text, values);
      return { rows: res.rows };
    },
  };
}

describe("QA-002 Regressions — Metadata, Dates, Atomicity & Nullable Intake", { concurrency: false }, () => {
  test("CRAFTSMAN_BRANCHES category counts match actual definitions (9 / 5 / 6 / 3 = 23)", () => {
    assert.equal(CRAFTSMAN_BRANCHES.length, 23);
    const counts = CRAFTSMAN_BRANCHES.reduce<Record<string, number>>((acc, b) => {
      acc[b.category] = (acc[b.category] ?? 0) + 1;
      return acc;
    }, {});
    assert.equal(counts["Mekanik & Güç Aktarma"], 9);
    assert.equal(counts["Elektrik & Elektronik"], 5);
    assert.equal(counts["Gövde, Boya & Cam"], 6);
    assert.equal(counts["Donanım, Lastik & Bakım"], 3);
  });

  test("calculateRemainingDays & calculateBusinessStatus use real current date instead of frozen 2026-10-27", () => {
    const today = new Date().toISOString().slice(0, 10);
    const plus14 = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const minus2 = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);

    const rem = calculateRemainingDays(plus14, today);
    assert.equal(rem, 14);
    assert.equal(calculateRemainingDays(plus14), 14);
    assert.equal(calculateBusinessStatus(plus14, false), "ACTIVE");
    assert.equal(calculateBusinessStatus(minus2, false), "EXPIRED");
  });

  test("QA-003: Super Admin provisioning enforces role check, password length >= 8, no admin keys and no fake real-backend success", async () => {
    const saActions = await readFile("src/app/super-admin/actions.ts", "utf8");
    const saLayout = await readFile("src/app/super-admin/layout.tsx", "utf8");
    const localAuth = await readFile("src/server/local-auth.ts", "utf8");

    assert.match(saLayout, /verifyPlatformAdmin\(/);
    assert.match(saLayout, /Süper Admin/);
    assert.match(saActions, /verifyPlatformAdmin\(/);
    assert.match(saActions, /backendConfigured\(\)/);
    assert.doesNotMatch(saActions + localAuth, /SERVICE_ROLE_KEY|auth\.admin|service_role/i);
    assert.match(localAuth, /tempPassword\.length\s*<\s*8/);
    assert.match(localAuth, /caller\.role\s*!==\s*"Süper Admin"/);
    assert.match(localAuth, /hash:\s*hashPassword\(tempPassword\)/);
  });

  test("QA-004: Preset demo accounts, passwordless bypasses and automatic platform demo seeds are removed locally while Super Admin is preserved", async () => {
    const localAuth = await readFile("src/server/local-auth.ts", "utf8");
    const authActions = await readFile("src/app/auth/actions.ts", "utf8");
    const loginForm = await readFile("src/components/auth/login-form.tsx", "utf8");
    const loginFallback = await readFile("src/components/auth/login-fallback.tsx", "utf8");

    assert.equal(INITIAL_BUSINESSES.length, 0);
    assert.equal(INITIAL_EXTENSION_LOGS.length, 0);
    assert.equal(INITIAL_PLATFORM_PAYMENTS.length, 0);

    assert.doesNotMatch(
      localAuth,
      /startDemoSession|startServiceManagerSession|startTechnicianSession|password\.length\s*<\s*4/,
    );
    assert.match(localAuth, /isVerifiedDemoEmail\(normalizedEmail\)/);
    assert.match(localAuth, /verifyConfiguredSuperAdminPassword/);
    assert.match(localAuth, /startSuperAdminSession/);

    assert.doesNotMatch(
      authActions + loginForm + loginFallback,
      /startServiceManagerAction|startTechnicianAction|startDemoTrialAction|mehmet\.usta@sanayipro\.com|admin@sanayipro\.com/,
    );
    assert.match(authActions, /startSuperAdminAction/);
  });

  test("QA-005: getBackendConfigDiagnostics and readiness gate fail closed (503) when real backend is required", async () => {
    const emptyDiag = getBackendConfigDiagnostics({});
    assert.equal(emptyDiag.auth, "missing");
    assert.equal(emptyDiag.runtimeDb, "missing");
    assert.equal(emptyDiag.onboardingDb, "missing");
    assert.equal(emptyDiag.backendConfigured, false);
    assert.equal(emptyDiag.realBackendRequired, false);

    const invalidDiag = getBackendConfigDiagnostics({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_forbidden",
      DATABASE_URL: "postgresql://postgres:pw@db.example.com/app?schema=sanayipro&sslmode=verify-full",
      SANAYIPRO_REQUIRE_BACKEND: "1",
    });
    assert.equal(invalidDiag.auth, "invalid");
    assert.equal(invalidDiag.runtimeDb, "invalid");
    assert.equal(invalidDiag.backendConfigured, false);
    assert.equal(invalidDiag.realBackendRequired, true);
    assert.equal(isRealBackendRequired({ SANAYIPRO_PRODUCTION_DEPLOY: "1" }), true);

    const validDiag = getBackendConfigDiagnostics({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_safe_key",
      DATABASE_URL: "postgresql://sanayipro_runtime:pw@db.example.com/app?schema=sanayipro&sslmode=verify-full",
      ONBOARDING_DATABASE_URL: "postgresql://sanayipro_onboarding:pw@db.example.com/app?schema=sanayipro&sslmode=verify-full",
      SANAYIPRO_PRODUCTION_DEPLOY: "1",
    });
    assert.equal(validDiag.auth, "configured");
    assert.equal(validDiag.runtimeDb, "configured");
    assert.equal(validDiag.onboardingDb, "configured");
    assert.equal(validDiag.backendConfigured, true);
    assert.equal(validDiag.onboardingConfigured, true);
    assert.equal(validDiag.realBackendRequired, true);
    assert.equal(validDiag.localFallbackEnabled, false);

    const readyRoute = await readFile("src/app/api/ready/route.ts", "utf8");
    assert.match(readyRoute, /diag\.realBackendRequired/);
    assert.match(readyRoute, /status:\s*503/);
    assert.match(readyRoute, /databasePersistence:\s*false/);
  });

  describe("Embedded PGlite — Transactional Bundle, Photos, Idempotency & Null Intakes", () => {
    let db: PGlite;
    const ownerUserId = id(901);
    let orgId = "";
    let branchId = "";
    let customerId = "";
    let vehicleId = "";

    async function asRuntime<T>(
      work: (client: OperationalSqlClient, actor: OperationalActor, tx: Transaction) => Promise<T>,
    ): Promise<T> {
      return db.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE sanayipro_runtime");
        await tx.query(
          "SELECT set_config('request.jwt.claims',$1,true), set_config('app.organization_id',$2,true), set_config('app.branch_id',$3,true)",
          [JSON.stringify({ sub: ownerUserId, role: "authenticated" }), orgId, branchId],
        );
        return work(
          txAsOperationalClient(tx),
          {
            userId: ownerUserId,
            organizationId: orgId,
            branchId,
            actorName: "Aykut QA Owner",
            actorRole: "OWNER",
          },
          tx,
        );
      });
    }

    before(async () => {
      db = await PGlite.create();
      await db.exec(`
        CREATE SCHEMA auth;
        CREATE TABLE auth.users(id uuid PRIMARY KEY);
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
          SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb ->> 'sub')::uuid
        $$;
        CREATE ROLE anon NOLOGIN;
        CREATE ROLE authenticated NOLOGIN;
        CREATE ROLE service_role NOLOGIN;
      `);
      await db.query("INSERT INTO auth.users(id) VALUES ($1)", [ownerUserId]);
      await db.exec(await readFile("prisma/bootstrap.sql", "utf8"));
      await db.exec("SET ROLE sanayipro_migrator");
      for (const migration of [
        "202610220001_tenant_foundation",
        "202610260001_onboarding_provisioning",
        "202611020001_operational_schema",
      ]) {
        await db.exec(
          await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"),
        );
      }
      await db.exec("RESET ROLE");

      await db.exec("SET ROLE sanayipro_onboarding");
      try {
        const sql: SqlClient = {
          query: async <R = Record<string, unknown>>(text: string, values: unknown[] = []) => {
            const res = await db.query<R>(text, values);
            return { rows: res.rows };
          },
        };
        const provisioned = await provisionOwner(sql, {
          userId: ownerUserId,
          displayName: "Aykut QA",
          organizationName: "Aykut Test Atölyesi (QA)",
          branchName: "Aykut Test Merkez",
        });
        orgId = provisioned.organizationId;
        branchId = provisioned.branchId;
      } finally {
        await db.exec("RESET ROLE");
      }

      await asRuntime(async (client, actor) => {
        const cust = await createCustomer(client, actor, {
          fullName: "QA Müşteri",
          phone: "0532 555 01 99",
          email: "",
        });
        customerId = cust.id;
        const veh = await createVehicle(client, actor, {
          customerId,
          plate: "34 QA 2026",
          brand: "Ford",
          model: "Focus",
          year: 2021,
          kilometer: null,
          fuelType: "Benzin",
        });
        vehicleId = veh.id;
      });
    });

    after(async () => {
      await db?.close();
    });

    test("Transactional rollback leaves zero orphan work orders or labor when follow-up note/photo fails", async () => {
      const candidateOrderId = id(9901);
      await assert.rejects(
        () =>
          asRuntime(async (client, actor) => {
            await createWorkOrder(client, actor, {
              id: candidateOrderId,
              customerId,
              vehicleId,
              complaint: "Atomiklik testi şikayeti",
              intakeKilometer: null,
              fuelLevel: null,
            });
            await addWorkOrderLabor(client, actor, {
              workOrderId: candidateOrderId,
              name: "Periyodik Kontrol",
              hourlyRate: 0,
            });
            // Empty note throws VALIDATION -> entire DB transaction rolls back!
            await addWorkOrderNote(client, actor, {
              workOrderId: candidateOrderId,
              content: "   ",
            });
          }),
        /Not içeriği boş olamaz/,
      );

      await db.exec("SET ROLE sanayipro_migrator");
      try {
        const orders = await db.query<{ c: number }>(
          "SELECT count(*)::int AS c FROM sanayipro.work_orders WHERE id = $1",
          [candidateOrderId],
        );
        const labor = await db.query<{ c: number }>(
          "SELECT count(*)::int AS c FROM sanayipro.work_order_labor_items WHERE work_order_id = $1",
          [candidateOrderId],
        );
        assert.equal(orders.rows[0].c, 0);
        assert.equal(labor.rows[0].c, 0);
      } finally {
        await db.exec("RESET ROLE");
      }
    });

    test("Nullable kilometer & fuel persist as SQL NULL and intake photos persist in intake_checklist_json", async () => {
      const orderId = id(9902);
      const samplePhoto = {
        area: "Ön",
        name: "on-tampon.png",
        dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      };

      await asRuntime(async (client, actor) => {
        await createWorkOrder(client, actor, {
          id: orderId,
          customerId,
          vehicleId,
          complaint: "Ölçülmemiş km & yakıt + fotoğraf testi",
          intakeKilometer: null,
          fuelLevel: null,
          intakeChecklistJson: {
            checklist: {},
            damage: "",
            keyCount: 1,
            leftItems: "",
            photos: [samplePhoto],
          },
        });
        await addWorkOrderLabor(client, actor, {
          workOrderId: orderId,
          name: "Görsel Kontrol",
          hourlyRate: 0,
        });
        await addWorkOrderNote(client, actor, {
          workOrderId: orderId,
          content: "Kabul fotoğrafı eklendi",
        });
      });

      await db.exec("SET ROLE sanayipro_migrator");
      try {
        const res = await db.query<{
          intake_kilometer: number | null;
          fuel_level: number | null;
          intake_checklist_json: { photos?: Array<{ area: string; dataUrl: string }> };
        }>(
          "SELECT intake_kilometer, fuel_level, intake_checklist_json FROM sanayipro.work_orders WHERE id = $1",
          [orderId],
        );
        assert.equal(res.rows[0].intake_kilometer, null);
        assert.equal(res.rows[0].fuel_level, null);
        assert.equal(res.rows[0].intake_checklist_json.photos?.length, 1);
        assert.equal(res.rows[0].intake_checklist_json.photos?.[0]?.area, "Ön");
      } finally {
        await db.exec("RESET ROLE");
      }
    });
  });
});
