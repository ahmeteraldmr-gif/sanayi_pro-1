import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import {
  provisionOwner,
  type SqlClient,
} from "../../src/server/onboarding-core";
import {
  addWorkOrderLabor,
  addWorkOrderNote,
  assignTechnicianToWorkOrder,
  createAppointment,
  createCustomer,
  createStaffMember,
  createVehicle,
  createWorkOrder,
  recordPayment,
  updateWorkOrderDetails,
  type OperationalActor,
  type OperationalSqlClient,
} from "../../src/server/operations-core";
import {
  DEFAULT_BRANCH_TIMEZONE,
  getTodayCollectedAmount,
  isSameDayInZone,
} from "../../src/lib/timezone";
import {
  latestVehicleMileage,
  parseQuickMileageInput,
  workOrderRef,
} from "../../src/lib/demo-data";
import { TRAINING_TRACKS, INITIAL_TRAINING_PROGRESS } from "../../src/lib/training-data";

const uuid = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

function txAsOperationalClient(tx: Transaction): OperationalSqlClient {
  return {
    async query<R = Record<string, unknown>>(text: string, values: unknown[] = []) {
      const res = await tx.query<R>(text, values);
      return { rows: res.rows };
    },
  };
}

describe("QA-012 Regressions — Calendar, Quick Order, Finance, Istanbul Timezone, Team, Settings & Training", { concurrency: false }, () => {
  test("Bug #5: Bugünkü Tahsilat uses Europe/Istanbul day boundary at 00:05 TRT (23:59 yesterday = 0, 00:01 today = 20 TL)", async () => {
    // 2026-12-19 00:05:00 Europe/Istanbul === 2026-12-18 21:05:00Z (still Dec 18 in UTC!)
    const nowAt0005Trt = new Date("2026-12-18T21:05:00.000Z");
    const yesterday2359Trt = "2026-12-18T20:59:00.000Z"; // 2026-12-18 23:59:00+03:00
    const today0001Trt = "2026-12-18T21:01:00.000Z"; // 2026-12-19 00:01:00+03:00

    assert.equal(isSameDayInZone(yesterday2359Trt, nowAt0005Trt, DEFAULT_BRANCH_TIMEZONE), false);
    assert.equal(isSameDayInZone(today0001Trt, nowAt0005Trt, DEFAULT_BRANCH_TIMEZONE), true);

    const collected = getTodayCollectedAmount(
      [
        { amount: 100, at: yesterday2359Trt },
        { amount: 20, at: today0001Trt },
      ],
      nowAt0005Trt,
      DEFAULT_BRANCH_TIMEZONE,
    );
    assert.equal(collected, 20);

    // Ensure Finance, Dashboard, Team & Tech Home no longer compare via UTC toISOString().slice(0, 10)
    const financeSrc = await readFile("src/components/modules/finance-reports.tsx", "utf8");
    const dashboardSrc = await readFile("src/components/dashboard/dashboard.tsx", "utf8");
    const techHomeSrc = await readFile("src/components/dashboard/technician-quick-home.tsx", "utf8");
    const teamSrc = await readFile("src/components/modules/team-calendar.tsx", "utf8");

    assert.ok(financeSrc.includes("getTodayCollectedAmount("));
    assert.equal(financeSrc.includes("new Date().toISOString().slice(0, 10)"), false);
    assert.ok(dashboardSrc.includes("getTodayCollectedAmount("));
    assert.equal(dashboardSrc.includes("new Date().toISOString().slice(0, 10)"), false);
    assert.ok(techHomeSrc.includes("isSameDayInZone("));
    assert.equal(techHomeSrc.includes("new Date().toISOString().slice(0, 10)"), false);
    assert.ok(teamSrc.includes("isSameDayInZone("));
    assert.equal(teamSrc.includes("new Date().toISOString().slice(0, 10)"), false);
  });

  test("Bug #3 parser: parseQuickMileageInput accepts empty, integer, Turkish 29.200 & 29 200 and rejects invalid values", async () => {
    assert.deepEqual(parseQuickMileageInput(""), { ok: true, value: null });
    assert.deepEqual(parseQuickMileageInput("   "), { ok: true, value: null });
    assert.deepEqual(parseQuickMileageInput("29200"), { ok: true, value: 29200 });
    assert.deepEqual(parseQuickMileageInput("29.200"), { ok: true, value: 29200 });
    assert.deepEqual(parseQuickMileageInput("29 200"), { ok: true, value: 29200 });
    assert.equal(parseQuickMileageInput("29.5").ok, false);
    assert.equal(parseQuickMileageInput("-100").ok, false);
    assert.equal(parseQuickMileageInput("25000", 29000).ok, false);

    const drawerSrc = await readFile("src/components/app-shell/quick-flow-drawer.tsx", "utf8");
    const appCssSrc = await readFile("src/app/app/application.css", "utf8");
    assert.ok(drawerSrc.includes('id="quick-wo-km"'));
    assert.ok(drawerSrc.includes('type="text"'));
    assert.ok(drawerSrc.includes("parseQuickMileageInput("));
    assert.ok(drawerSrc.includes("useState<string[]>([])"));
    assert.ok(drawerSrc.includes("createPortal(drawerContent, document.body)"));
    assert.ok(drawerSrc.includes("noValidate"));
    assert.ok(drawerSrc.includes("if (!result.orderId)"));
    assert.ok(appCssSrc.includes(".ux-template-pill.is-selected"));
    assert.ok(appCssSrc.includes(".ux-tech-selector-card.is-chosen"));
  });

  test("Bugs #1, #2, #4, #6, #7, #8 UI & Action contracts hold", async () => {
    // Bug #1 & #2: Calendar requires explicit selection, preserves filter, awaits server confirmation
    const calendarSrc = await readFile("src/components/modules/schedule-calendar.tsx", "utf8");
    assert.equal(calendarSrc.includes('setNewSelectedVehicleId(demo.vehicles[0]?.id || "")'), false);
    assert.equal(calendarSrc.includes('setNewTechnicianId(branchTechnicians[0]?.id || "")'), false);
    assert.ok(calendarSrc.includes("await demo.addAppointmentAsync("));
    assert.ok(calendarSrc.includes("pendingAppointmentIdRef"));
    assert.ok(calendarSrc.includes('data-testid="selected-appointment-vehicle"'));

    const demoProviderSrc = await readFile("src/components/app-shell/demo-provider.tsx", "utf8");
    assert.ok(demoProviderSrc.includes("addAppointmentAsync"));
    assert.ok(demoProviderSrc.includes("collectPaymentAsync"));

    // Bug #4: QuickActions dialog does not lock out 2nd partial payment
    const quickActionsSrc = await readFile("src/components/app-shell/quick-actions.tsx", "utf8");
    assert.equal(quickActionsSrc.includes("lock.current = true"), false);
    assert.ok(quickActionsSrc.includes("await demo.collectPaymentAsync("));
    assert.ok(quickActionsSrc.includes("setSelectedOrder(orderId)"));

    // Bug #6: Team uses real branch label instead of hardcoded branches lookup
    const teamSrc = await readFile("src/components/modules/team-calendar.tsx", "utf8");
    assert.equal(teamSrc.includes("branches.find((b) => b.id === e.branchId)?.name"), false);
    assert.ok(teamSrc.includes("demo.branchLabel(e.branchId)"));

    // Bug #7: Settings / Branş persists via server action & reloads in AppLayout
    const actionsSrc = await readFile("src/app/app/actions.ts", "utf8");
    const layoutSrc = await readFile("src/app/app/layout.tsx", "utf8");
    const settingsSrc = await readFile("src/components/modules/settings-help.tsx", "utf8");
    assert.ok(actionsSrc.includes("persistBusinessSettingsAction"));
    assert.ok(actionsSrc.includes("business_settings"));
    assert.ok(layoutSrc.includes("meta?.business_settings"));
    assert.ok(settingsSrc.includes("persistBusinessSettingsAction("));

    // Bug #8: Training progress persists cleanly & visible highlight ignores 0x0 responsive duplicates
    const trainingCtxSrc = await readFile("src/components/training/training-context.tsx", "utf8");
    const guideSrc = await readFile("src/components/training/interactive-guide.tsx", "utf8");
    assert.match(trainingCtxSrc, /"training-progress",\s*INITIAL_TRAINING_PROGRESS,\s*true/);
    assert.match(trainingCtxSrc, /"training-active-track-id",\s*null,\s*true/);
    assert.match(trainingCtxSrc, /"training-welcome-dismissed",\s*false,\s*true/);
    assert.ok(guideSrc.includes("isElementVisible"));

    const overviewTrack = TRAINING_TRACKS.find((t) => t.id === "overview");
    assert.ok(overviewTrack);
    assert.equal(overviewTrack.steps.length, 5);
    assert.equal(overviewTrack.steps[2]?.id, "ov-quick-action");
    assert.equal(INITIAL_TRAINING_PROGRESS.overview.status, "not_started");
  });

  describe("Embedded PGlite — Calendar 15/15 & Idempotency, Quick Work Order, 40+60 Partial Payments", () => {
    let db: PGlite;
    const ownerUserId = uuid(1201);
    let orgId = "";
    let branchId = "";
    let customerId = "";
    let vehicleAId = "";
    let vehicleBId = "";
    let staffId = "";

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
            actorName: "Aykut QA",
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
          organizationName: "QA Test Atölyesi",
          branchName: "QA Test Şubesi",
        });
        orgId = provisioned.organizationId;
        branchId = provisioned.branchId;
      } finally {
        await db.exec("RESET ROLE");
      }

      await asRuntime(async (client, actor) => {
        const cust = await createCustomer(client, actor, {
          fullName: "R6 Test Müşterisi",
          phone: "0532 100 18 01",
        });
        customerId = cust.id;
        const vA = await createVehicle(client, actor, {
          customerId,
          plate: "31 QAZ 1825",
          brand: "Hyundai",
          model: "i20",
          year: 2020,
        });
        vehicleAId = vA.id;
        const vB = await createVehicle(client, actor, {
          customerId,
          plate: "31 QAZ 1801",
          brand: "Fiat",
          model: "Egea",
          year: 2022,
        });
        vehicleBId = vB.id;
        const staff = await createStaffMember(client, actor, {
          fullName: "Test Usta",
          roleTitle: "Usta",
          specialty: "Genel Bakım",
        });
        staffId = staff.id;
      });
    });

    after(async () => {
      await db?.close();
    });

    test("Bug #1 & #2: Vehicle B appointment matches B (never A), 15/15 persist cleanly, and UUID retries deduplicate", async () => {
      const firstId = uuid(2001);
      await asRuntime(async (client, actor) => {
        // Explicit selection of Vehicle B (not first Vehicle A)
        const appt = await createAppointment(client, actor, {
          id: firstId,
          vehicleId: vehicleBId,
          customerId,
          staffMemberId: null,
          startsAt: "2026-12-19T14:00:00.000Z", // 17:00 TRT
          durationMinutes: 60,
          serviceNote: "QA R6 1801 eşleşme kontrolü",
        });
        assert.equal(appt.vehicle_id, vehicleBId);
        assert.notEqual(appt.vehicle_id, vehicleAId);

        // Retrying with the exact same client UUID returns deduplicated row instead of duplicate
        const retried = await createAppointment(client, actor, {
          id: firstId,
          vehicleId: vehicleBId,
          customerId,
          staffMemberId: null,
          startsAt: "2026-12-19T14:00:00.000Z",
          durationMinutes: 60,
          serviceNote: "QA R6 1801 eşleşme kontrolü",
        });
        assert.equal((retried as { deduplicated?: boolean }).deduplicated, true);
        assert.equal(retried.id, firstId);

        // Create 14 more appointments across Dec 18-19 08:00-14:00 (total = 15)
        for (let i = 2; i <= 15; i++) {
          const day = i <= 8 ? "18" : "19";
          const hour = 8 + ((i - 2) % 7);
          const hh = String(hour).padStart(2, "0");
          await createAppointment(client, actor, {
            id: uuid(2000 + i),
            vehicleId: i % 2 === 0 ? vehicleBId : vehicleAId,
            customerId,
            staffMemberId: null,
            startsAt: `2026-12-${day}T${hh}:00:00+03:00`,
            durationMinutes: 60,
            serviceNote: `QA R6 ${String(i).padStart(2, "0")}`,
          });
        }

        // Verify technician conflict still rejects overlapping technician slot cleanly
        await createAppointment(client, actor, {
          id: uuid(2090),
          vehicleId: vehicleBId,
          customerId,
          staffMemberId: staffId,
          startsAt: "2026-12-20T09:00:00+03:00",
          durationMinutes: 60,
          serviceNote: "Usta slot 1",
        });
        await assert.rejects(
          () =>
            createAppointment(client, actor, {
              id: uuid(2091),
              vehicleId: vehicleAId,
              customerId,
              staffMemberId: staffId,
              startsAt: "2026-12-20T09:30:00+03:00",
              durationMinutes: 60,
              serviceNote: "Usta çakışma kontrolü",
            }),
          /randevusu var/,
        );
      });

      const persisted = await asRuntime(async (client) => {
        const res = await client.query<{ id: string; vehicle_id: string; service_note: string }>(
          "SELECT id, vehicle_id, service_note FROM sanayipro.appointments WHERE service_note LIKE 'QA R6 %' ORDER BY service_note ASC",
        );
        return res.rows;
      });
      assert.equal(persisted.length, 15);
      const firstReadback = persisted.find((r) => r.id === firstId);
      assert.equal(firstReadback?.vehicle_id, vehicleBId);
    });

    test("Bug #3 & #4: Work order with null & 29200 km persists, and 40 + 60 TL partial payments settle 100 TL to 0 balance", async () => {
      const woNullKmId = uuid(3001);
      const wo29200Id = uuid(3002);

      await asRuntime(async (client, actor) => {
        const wo1 = await createWorkOrder(client, actor, {
          id: woNullKmId,
          customerId,
          vehicleId: vehicleAId,
          primaryTechnicianId: staffId,
          complaint: "Yağ Bakımı işlemi talep edildi",
          intakeKilometer: null,
        });
        assert.equal(wo1.id, woNullKmId);

        const wo2 = await createWorkOrder(client, actor, {
          id: wo29200Id,
          customerId,
          vehicleId: vehicleBId,
          primaryTechnicianId: staffId,
          complaint: "Yağ Bakımı işlemi talep edildi",
          intakeKilometer: 29200,
        });
        assert.equal(wo2.id, wo29200Id);

        await addWorkOrderLabor(client, actor, {
          workOrderId: woNullKmId,
          name: "Yağ Bakımı",
          hourlyRate: 0,
        });
        await addWorkOrderLabor(client, actor, {
          workOrderId: wo29200Id,
          name: "Yağ Bakımı",
          hours: 1,
          hourlyRate: 100,
        });
        await updateWorkOrderDetails(client, actor, {
          workOrderId: wo29200Id,
          approvalStatus: "APPROVED",
        });

        const pay1 = await recordPayment(client, actor, {
          workOrderId: wo29200Id,
          amount: 40,
        });
        assert.equal(pay1.paidAmount, 40);
        assert.equal(pay1.remainingBalance, 60);

        const pay2 = await recordPayment(client, actor, {
          workOrderId: wo29200Id,
          amount: 60,
        });
        assert.equal(pay2.paidAmount, 100);
        assert.equal(pay2.remainingBalance, 0);

        await assert.rejects(
          () => recordPayment(client, actor, { workOrderId: wo29200Id, amount: 1 }),
          /kalan bakiyeyi aşamaz/,
        );
      });

      const verified = await asRuntime(async (client) => {
        const woRows = await client.query<{
          id: string;
          intake_kilometer: number | null;
          grand_total: string;
          paid_amount: string;
        }>(
          "SELECT id, intake_kilometer, grand_total::text, paid_amount::text FROM sanayipro.work_orders WHERE id IN ($1, $2) ORDER BY id",
          [woNullKmId, wo29200Id],
        );
        const payRows = await client.query<{ amount: string }>(
          "SELECT amount::text FROM sanayipro.payments WHERE work_order_id = $1 ORDER BY paid_at ASC",
          [wo29200Id],
        );
        return { woRows: woRows.rows, payRows: payRows.rows };
      });

      assert.equal(verified.woRows.length, 2);
      assert.equal(verified.woRows[0]?.intake_kilometer, null);
      assert.equal(verified.woRows[1]?.intake_kilometer, 29200);
      assert.equal(Number(verified.woRows[1]?.grand_total), 100);
      assert.equal(Number(verified.woRows[1]?.paid_amount), 100);
      assert.deepEqual(verified.payRows.map((r) => Number(r.amount)), [40, 60]);
    });

    test("Global Search mileage & readable workOrderRef regressions (QA-014)", async () => {
      assert.equal(
        latestVehicleMileage(
          { mileage: 34000, lastService: null },
          [{ intakeMileage: null }],
        ),
        34000,
      );
      assert.equal(
        latestVehicleMileage(
          { mileage: 34000, lastService: { date: "2026-10-01", title: "Bakım", mileage: 31000 } },
          [{ intakeMileage: 35200 }, { intakeMileage: null }],
        ),
        35200,
      );
      assert.equal(
        latestVehicleMileage({ mileage: undefined, lastService: null }, [{ intakeMileage: null }]),
        0,
      );

      assert.equal(
        workOrderRef({
          id: "96cf5ed2-856a-4e74-96a8-2471ecc9fec5",
          orderNumber: "WO-2026-C9FEC5",
        }),
        "#WO-2026-C9FEC5",
      );
      assert.equal(
        workOrderRef({
          id: "WO-2026-C9FEC5",
          orderNumber: undefined,
        }),
        "#WO-2026-C9FEC5",
      );

      const v34kId = uuid(3101);
      const woNoKmId = "96cf5ed2-856a-4e74-96a8-2471ec719b41";
      await asRuntime(async (client, actor) => {
        const veh = await createVehicle(client, actor, {
          id: v34kId,
          customerId,
          plate: "31 QAT 2113",
          brand: "Renault",
          model: "Megane",
          year: 2021,
          kilometer: 34000,
        });
        assert.equal(veh.kilometer, 34000);

        const wo = await createWorkOrder(client, actor, {
          id: woNoKmId,
          customerId,
          vehicleId: v34kId,
          primaryTechnicianId: staffId,
          complaint: "Hızlı kontrol",
          intakeKilometer: null,
        });
        assert.match(wo.order_number, /^WO-\d{4}-719B41$/);
      });

      const dbCheck = await asRuntime(async (client) => {
        const vRes = await client.query<{ kilometer: number | null; last_service_at: string | null }>(
          "SELECT kilometer, last_service_at::text FROM sanayipro.vehicles WHERE id = $1",
          [v34kId],
        );
        const wRes = await client.query<{ order_number: string; intake_kilometer: number | null }>(
          "SELECT order_number, intake_kilometer FROM sanayipro.work_orders WHERE id = $1",
          [woNoKmId],
        );
        return { vehicle: vRes.rows[0], workOrder: wRes.rows[0] };
      });

      assert.equal(dbCheck.vehicle?.kilometer, 34000);
      assert.equal(dbCheck.vehicle?.last_service_at, null);
      assert.equal(dbCheck.workOrder?.intake_kilometer, null);
      assert.match(dbCheck.workOrder?.order_number ?? "", /^WO-\d{4}-719B41$/);
    });

    test("Internal note author comes from authenticated user (Owner vs Technician) and persists across technician reassignment (QA-016)", async () => {
      const woNotesId = uuid(3201);
      const vNotesId = uuid(3202);
      const techUserId = uuid(999);
      let secondStaffId = "";

      // Create second technician staff + separate vehicle + separate technician Auth/UserProfile + branch membership
      await asRuntime(async (client, actor) => {
        const s2 = await createStaffMember(client, actor, {
          fullName: "QA İkinci Usta",
          roleTitle: "Usta",
          specialty: "Elektrik",
        });
        secondStaffId = s2.id;

        await createVehicle(client, actor, {
          id: vNotesId,
          customerId,
          plate: "31 NOT 3202",
          brand: "Ford",
          model: "Focus",
          year: 2022,
        });

        await createWorkOrder(client, actor, {
          id: woNotesId,
          customerId,
          vehicleId: vNotesId,
          primaryTechnicianId: staffId, // Assigned tech is "Test Usta", NOT owner "Aykut QA"
          complaint: "İç not yazar testi",
        });

        // Owner adds a note: author MUST be session owner "Aykut QA", NOT assigned tech "Test Usta"
        await addWorkOrderNote(client, actor, {
          workOrderId: woNotesId,
          content: "İşletme sahibi notu",
        });

        // Reassign work order to second technician: prior note's author MUST NOT change!
        await assignTechnicianToWorkOrder(client, actor, {
          workOrderId: woNotesId,
          staffMemberId: secondStaffId,
        });
      });

      // Provision technician Auth user & membership directly under superuser/migrator for isolated second-user login test
      await db.query("INSERT INTO auth.users(id) VALUES ($1)", [techUserId]);
      await db.query("INSERT INTO sanayipro.user_profiles(id, display_name) VALUES ($1, $2)", [
        techUserId,
        "QA Usta Filtre",
      ]);
      const techRoleRes = await db.query<{ id: string }>(
        "SELECT id FROM sanayipro.roles WHERE organization_id = $1 AND code = 'technician' LIMIT 1",
        [orgId],
      );
      const ownerRoleRes = await db.query<{ id: string }>(
        "SELECT id FROM sanayipro.roles WHERE organization_id = $1 AND code = 'owner' LIMIT 1",
        [orgId],
      );
      const techRoleId = techRoleRes.rows[0]?.id ?? ownerRoleRes.rows[0]?.id;
      await db.query(
        "INSERT INTO sanayipro.organization_memberships(organization_id, user_id, role_id) VALUES ($1, $2, $3)",
        [orgId, techUserId, techRoleId],
      );
      await db.query(
        "INSERT INTO sanayipro.branch_memberships(branch_id, organization_id, user_id, role_id) VALUES ($1, $2, $3, $4)",
        [branchId, orgId, techUserId, techRoleId],
      );

      // Technician user writes a note -> saved with "QA Usta Filtre"
      await db.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE sanayipro_runtime");
        await tx.query(
          "SELECT set_config('request.jwt.claims',$1,true), set_config('app.organization_id',$2,true), set_config('app.branch_id',$3,true)",
          [JSON.stringify({ sub: techUserId, role: "authenticated" }), orgId, branchId],
        );
        const client = txAsOperationalClient(tx);
        await addWorkOrderNote(
          client,
          {
            userId: techUserId,
            organizationId: orgId,
            branchId,
            actorName: "QA Usta Filtre",
            actorRole: "Teknisyen",
          },
          {
            workOrderId: woNotesId,
            content: "Teknisyen notu",
          },
        );
      });

      const notesCheck = await asRuntime(async (client) => {
        const res = await client.query<{ content: string; author_name: string }>(
          "SELECT content, author_name FROM sanayipro.work_order_notes WHERE work_order_id = $1 ORDER BY created_at ASC, id ASC",
          [woNotesId],
        );
        return res.rows;
      });

      assert.equal(notesCheck.length, 2);
      const ownerNote = notesCheck.find((n) => n.content === "İşletme sahibi notu");
      const techNote = notesCheck.find((n) => n.content === "Teknisyen notu");
      assert.equal(ownerNote?.author_name, "Aykut QA");
      assert.equal(techNote?.author_name, "QA Usta Filtre");
    });
  });
});
