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
  localAuthEnabled,
} from "../../src/server/security";
import {
  addWorkOrderLabor,
  addWorkOrderNote,
  adjustInventoryStock,
  createCustomer,
  createInventoryItem,
  createVehicle,
  createWorkOrder,
  upsertSupplier,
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
    assert.match(readyRoute, /!diag\.backendConfigured/);
    assert.match(readyRoute, /status:\s*503/);
    assert.match(readyRoute, /ready:\s*false/);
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

    test("QA-005 follow-up: Platform Admin sees all organizations via RLS while non-admin sees none", async () => {
      const otherOwnerId = id(902);
      const platformAdminId = id(903);
      await db.query("INSERT INTO auth.users(id) VALUES ($1), ($2)", [otherOwnerId, platformAdminId]);
      await db.exec("SET ROLE sanayipro_onboarding");
      let secondOrgId = "";
      try {
        const sql: SqlClient = {
          query: async <R = Record<string, unknown>>(text: string, values: unknown[] = []) => {
            const res = await db.query<R>(text, values);
            return { rows: res.rows };
          },
        };
        const second = await provisionOwner(sql, {
          userId: otherOwnerId,
          displayName: "İkinci İşletme Sahibi",
          organizationName: "İkinci Gerçek Servis QA5",
          branchName: "Ana Şube",
        });
        secondOrgId = second.organizationId;
      } finally {
        await db.exec("RESET ROLE");
      }

      await db.exec("SET ROLE sanayipro_migrator");
      try {
        await db.query(
          "INSERT INTO sanayipro.user_profiles(id, display_name) VALUES ($1, 'Platform Admin') ON CONFLICT (id) DO NOTHING",
          [platformAdminId],
        );
        await db.query(
          "INSERT INTO sanayipro.platform_admins(user_id, email, active) VALUES ($1, 'platform-admin@example.com', true)",
          [platformAdminId],
        );
      } finally {
        await db.exec("RESET ROLE");
      }

      // 1. Authorized platform admin reads BOTH organizations across tenants via RLS
      const adminOrgs = await db.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE sanayipro_runtime");
        await tx.query(
          "SELECT set_config('request.jwt.claims',$1,true), set_config('app.organization_id','',true), set_config('app.branch_id','',true)",
          [JSON.stringify({ sub: platformAdminId, role: "authenticated" })],
        );
        const pa = await tx.query<{ user_id: string }>(
          "SELECT user_id FROM sanayipro.platform_admins WHERE user_id = auth.uid() AND active = true LIMIT 1",
        );
        assert.equal(pa.rows.length, 1);
        const orgs = await tx.query<{ id: string; name: string }>(
          "SELECT id, name FROM sanayipro.organizations ORDER BY name",
        );
        return orgs.rows;
      });
      assert.ok(adminOrgs.some((o) => o.id === orgId && o.name === "Aykut Test Atölyesi (QA)"));
      assert.ok(adminOrgs.some((o) => o.id === secondOrgId && o.name === "İkinci Gerçek Servis QA5"));

      // 2. Non-admin owner reads ONLY own organization and 0 platform_admins rows
      const ownerView = await db.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE sanayipro_runtime");
        await tx.query(
          "SELECT set_config('request.jwt.claims',$1,true), set_config('app.organization_id','',true), set_config('app.branch_id','',true)",
          [JSON.stringify({ sub: ownerUserId, role: "authenticated" })],
        );
        const pa = await tx.query("SELECT user_id FROM sanayipro.platform_admins");
        const orgs = await tx.query<{ id: string }>("SELECT id FROM sanayipro.organizations");
        return { paCount: pa.rows.length, orgIds: orgs.rows.map((r) => r.id) };
      });
      assert.equal(ownerView.paCount, 0);
      assert.deepEqual(ownerView.orgIds, [orgId]);
    });

    test("QA-006: Supplier, part opening stock (5), stock in/out, movements and work order labor persist in PostgreSQL", async () => {
      const supplierId = id(7001);
      const partId = id(7002);
      const orderId = id(7003);

      await asRuntime(async (client, actor) => {
        const sup = await upsertSupplier(client, actor, {
          id: supplierId,
          name: "QA Tedarik Ltd.",
          contactName: "Test Yetkili",
          phone: "0532 100 20 30",
        });
        assert.equal(sup.id, supplierId);

        const item = await createInventoryItem(client, actor, {
          id: partId,
          supplierId,
          sku: "QA-PRT-005",
          name: "Sentetik Fren Balatası",
          stockQty: 5,
          minStockQty: 2,
          unitPrice: 750,
          unitCost: 420,
        });
        assert.equal(item.id, partId);
        assert.equal(item.stock_qty, 5);

        const stockIn = await adjustInventoryStock(client, actor, {
          inventoryItemId: partId,
          mode: "entry",
          quantity: 3,
          note: "Ek stok girişi",
        });
        assert.equal(stockIn.stockQty, 8);
        assert.equal(stockIn.delta, 3);

        const stockOut = await adjustInventoryStock(client, actor, {
          inventoryItemId: partId,
          mode: "out",
          quantity: 2,
          note: "Atölye çıkışı",
        });
        assert.equal(stockOut.stockQty, 6);
        assert.equal(stockOut.delta, -2);

        await assert.rejects(
          () =>
            adjustInventoryStock(client, actor, {
              inventoryItemId: partId,
              mode: "out",
              quantity: 99,
            }),
          /yetersiz/,
        );

        const qa6Vehicle = await createVehicle(client, actor, {
          customerId,
          plate: "34 QA 6006",
          brand: "Renault",
          model: "Megane",
          year: 2022,
          kilometer: 18500,
          fuelType: "Dizel",
        });

        await createWorkOrder(client, actor, {
          id: orderId,
          orderNumber: "WO-QA-6006",
          customerId,
          vehicleId: qa6Vehicle.id,
          complaint: "Bakım ve işçilik testi",
        });
        const laborRes = await addWorkOrderLabor(client, actor, {
          workOrderId: orderId,
          name: "Sentetik İşçilik",
          hours: 1,
          hourlyRate: 100,
        });
        assert.equal(laborRes.totalPrice, 100);
        assert.equal(laborRes.grandTotal, 100);
      });

      const persisted = await asRuntime(async (client) => {
        const inv = await client.query<{ stock_qty: number }>(
          "SELECT stock_qty FROM sanayipro.inventory_items WHERE id = $1",
          [partId],
        );
        const movs = await client.query<{ movement_type: string; quantity_delta: number }>(
          "SELECT movement_type, quantity_delta FROM sanayipro.inventory_movements WHERE inventory_item_id = $1 ORDER BY created_at ASC",
          [partId],
        );
        const wo = await client.query<{ labor_total: string; grand_total: string }>(
          "SELECT labor_total::text, grand_total::text FROM sanayipro.work_orders WHERE id = $1",
          [orderId],
        );
        const laborRows = await client.query<{ name: string; total_price: string }>(
          "SELECT name, total_price::text FROM sanayipro.work_order_labor_items WHERE work_order_id = $1",
          [orderId],
        );
        return {
          stockQty: inv.rows[0]?.stock_qty,
          movements: movs.rows,
          wo: wo.rows[0],
          laborRows: laborRows.rows,
        };
      });

      assert.equal(persisted.stockQty, 6);
      assert.deepEqual(
        persisted.movements.map((m) => [m.movement_type, m.quantity_delta]),
        [
          ["INITIAL_IN", 5],
          ["STOCK_IN", 3],
          ["STOCK_OUT", -2],
        ],
      );
      assert.equal(Number(persisted.wo?.labor_total), 100);
      assert.equal(Number(persisted.wo?.grand_total), 100);
      assert.equal(persisted.laborRows[0]?.name, "Sentetik İşçilik");
      assert.equal(Number(persisted.laborRows[0]?.total_price), 100);
    });

    test("QA-006: Detail code removes duplicate #WO- prefix, diagnosis block offers same-screen approval, and employee defaults safely", async () => {
      const detailSrc = await readFile("src/components/work-orders/work-order-detail.tsx", "utf8");
      assert.equal(detailSrc.includes("#WO-{order.id}"), false);
      assert.ok(detailSrc.includes("displayOrderCode"));

      const actionsSrc = await readFile("src/components/work-orders/order-actions.tsx", "utf8");
      assert.equal(actionsSrc.includes("Teklif ve Onay sekmesinden"), false);
      assert.ok(actionsSrc.includes("onApproved={() =>"));

      const teamSrc = await readFile("src/components/modules/team-calendar.tsx", "utf8");
      assert.ok(teamSrc.includes("safeDefaultRole"));
      assert.ok(teamSrc.includes("availableBranches"));
    });

    test("fails closed in unconfigured production unless SANAYIPRO_ALLOW_LOCAL_DEMO=1 is explicitly enabled", async () => {
      assert.equal(localAuthEnabled({ NODE_ENV: "production" }), false);
      assert.equal(
        localAuthEnabled({ NODE_ENV: "production", SANAYIPRO_ALLOW_LOCAL_DEMO: "1" }),
        true,
      );
      assert.equal(
        localAuthEnabled({
          NODE_ENV: "production",
          SANAYIPRO_ALLOW_LOCAL_DEMO: "1",
          SANAYIPRO_PRODUCTION_DEPLOY: "1",
        }),
        false,
      );
      assert.equal(
        localAuthEnabled({
          NODE_ENV: "production",
          SANAYIPRO_ALLOW_LOCAL_DEMO: "1",
          SANAYIPRO_REQUIRE_BACKEND: "1",
        }),
        false,
      );

      const registerPage = await readFile("src/app/register/page.tsx", "utf8");
      assert.ok(registerPage.includes("registrationAvailable"));
      assert.ok(registerPage.includes("localDemoMode"));

      const registerForm = await readFile("src/components/auth/register-form.tsx", "utf8");
      assert.ok(registerForm.includes("registrationAvailable = false"));
      assert.ok(registerForm.includes("formDisabled"));

      const loginForm = await readFile("src/components/auth/login-form.tsx", "utf8");
      assert.ok(loginForm.includes("demoEnabled = false"));
      assert.ok(loginForm.includes("signInAvailable"));

      const localAuthSrc = await readFile("src/server/local-auth.ts", "utf8");
      assert.ok(localAuthSrc.includes("USERS_COOKIE_MAX_BYTES") || localAuthSrc.includes("> 3800"));
    });

    test("hosted Supabase compat, schema readiness probe, and interrupted onboarding recovery are enforced", async () => {
      const bootstrapSrc = await readFile("prisma/bootstrap.sql", "utf8");
      assert.ok(bootstrapSrc.includes("CREATE OR REPLACE FUNCTION sanayipro.current_user_id()"));
      assert.ok(bootstrapSrc.includes("CREATE TABLE IF NOT EXISTS sanayipro.user_profiles"));

      const readyRoute = await readFile("src/app/api/ready/route.ts", "utf8");
      assert.ok(readyRoute.includes("dbCheck.reason"));
      assert.ok(readyRoute.includes("databasePersistence: false"));

      const dbSrc = await readFile("src/server/database.ts", "utf8");
      assert.ok(dbSrc.includes("REQUIRED_SCHEMA_TABLES"));
      assert.ok(dbSrc.includes("schema_missing"));

      const tenantPage = await readFile("src/app/auth/tenant/page.tsx", "utf8");
      assert.ok(tenantPage.includes("completeInterruptedOnboardingAction"));

      const actionsSrc = await readFile("src/app/auth/actions.ts", "utf8");
      assert.ok(actionsSrc.includes("isDatabaseSchemaOrConnectionError"));
      assert.ok(actionsSrc.includes("completeInterruptedOnboardingAction"));
    });
  });
});
