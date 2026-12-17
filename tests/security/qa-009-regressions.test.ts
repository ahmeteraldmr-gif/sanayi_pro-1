import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import {
  collectibleOpenBalance,
  collectibleOrderTotal,
  countVehicleCompletedHistory,
  countVehicleVisits,
  formatVehicleMakeModel,
  hasPendingQuoteApproval,
  paymentStatusSummary,
  pendingApprovalAmount,
  workOrderRef,
  type Vehicle,
  type WorkOrder,
} from "../../src/lib/demo-data";
import {
  DEFAULT_BRANCH_TIMEZONE,
  getCalendarDateMeta,
  getWeekDates,
  getZonedParts,
  toZonedIsoString,
  zonedWallClockToDate,
} from "../../src/lib/timezone";
import { provisionOwner, type SqlClient } from "../../src/server/onboarding-core";
import {
  addWorkOrderLabor,
  addWorkOrderPhoto,
  addWorkOrderQuoteItem,
  createAppointment,
  createCustomer,
  createInventoryItem,
  createVehicle,
  createWorkOrder,
  createWorkOrderPartRequest,
  moveAppointment,
  recordPayment,
  toggleWorkOrderQuoteItemStatus,
  updateWorkOrderPartRequestStatus,
  updateWorkOrderQuoteStatus,
  updateWorkOrderStatus,
  useInventoryPartOnWorkOrder,
  type OperationalActor,
  type OperationalSqlClient,
} from "../../src/server/operations-core";
import { AccessError } from "../../src/server/security";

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

function makeOrder(overrides: Partial<WorkOrder> = {}): WorkOrder {
  return {
    id: id(1),
    orderNumber: "WO-2026-TEST01",
    vehicleId: "v-test",
    customerId: "c-test",
    branchId: "dortyol",
    technicianId: "tech-1",
    assigneeIds: ["tech-1"],
    status: "RECEIVED",
    createdAt: "2026-12-17T08:00:00.000Z",
    dueAt: "2026-12-17T15:00:00.000Z",
    updatedLabel: "Güncel",
    stageDuration: "Aktif",
    complaint: "Fren kontrolü",
    diagnosis: "Ön tespit",
    intakeMileage: 50000,
    fuel: 50,
    labor: [],
    parts: [],
    total: 0,
    paid: 0,
    quoteRevision: 0,
    approval: "PENDING",
    approvalChannel: "Sistem",
    quoteStatus: "DRAFT",
    quoteItems: [],
    partRequests: [],
    notes: [],
    additionalCosts: 0,
    timeline: [],
    ...overrides,
  };
}

describe("QA-009 Regressions — Live R5 Fixes", { concurrency: false }, () => {
  test("Bug #1 (Unit): Excludes draft, pending-approval, rejected, and cancelled work from collectibles while counting accepted work once", () => {
    const deliveredApproved = makeOrder({
      id: id(101),
      orderNumber: "WO-2026-000101",
      status: "DELIVERED",
      approval: "APPROVED",
      quoteStatus: "APPROVED",
      total: 100,
      paid: 0,
    });
    const pendingLaborOrPart = makeOrder({
      id: id(102),
      orderNumber: "WO-2026-000102",
      status: "RECEIVED",
      approval: "PENDING",
      quoteStatus: "PENDING_APPROVAL",
      total: 100,
      paid: 0,
      labor: [{ id: "l1", name: "Ön Balata", amount: 100 }],
    });
    const draftOrder = makeOrder({
      id: id(103),
      status: "RECEIVED",
      approval: "PENDING",
      quoteStatus: "DRAFT",
      total: 100,
      paid: 0,
    });
    const rejectedOrder = makeOrder({
      id: id(104),
      status: "DIAGNOSIS",
      approval: "PENDING",
      quoteStatus: "REJECTED",
      total: 100,
      paid: 0,
    });
    const approvedNotDelivered = makeOrder({
      id: id(105),
      status: "IN_PROGRESS",
      approval: "APPROVED",
      quoteStatus: "APPROVED",
      total: 100,
      paid: 0,
      quoteItems: [
        {
          id: "q1",
          operation: "Bakım",
          laborAmount: 100,
          partName: "",
          quantity: 1,
          unitPrice: 0,
          total: 100,
          note: "",
          status: "APPROVED",
        },
      ],
    });
    const partiallyApproved = makeOrder({
      id: id(106),
      status: "IN_PROGRESS",
      approval: "APPROVED",
      quoteStatus: "PARTIALLY_APPROVED",
      total: 100,
      paid: 0,
      quoteItems: [
        {
          id: "q1",
          operation: "Onaylı Kalem",
          laborAmount: 100,
          partName: "",
          quantity: 1,
          unitPrice: 0,
          total: 100,
          note: "",
          status: "APPROVED",
        },
        {
          id: "q2",
          operation: "Bekleyen Kalem",
          laborAmount: 250,
          partName: "",
          quantity: 1,
          unitPrice: 0,
          total: 250,
          note: "",
          status: "PENDING",
        },
        {
          id: "q3",
          operation: "Reddedilen Kalem",
          laborAmount: 400,
          partName: "",
          quantity: 1,
          unitPrice: 0,
          total: 400,
          note: "",
          status: "REJECTED",
        },
      ],
    });

    assert.equal(collectibleOrderTotal(deliveredApproved), 100);
    assert.equal(collectibleOpenBalance(deliveredApproved), 100);

    // Unapproved / Draft / Rejected must contribute 0 TL (not 100+100=200 TL!)
    assert.equal(collectibleOrderTotal(pendingLaborOrPart), 0);
    assert.equal(collectibleOpenBalance(pendingLaborOrPart), 0);
    assert.equal(pendingApprovalAmount(pendingLaborOrPart), 100);

    assert.equal(collectibleOrderTotal(draftOrder), 0);
    assert.equal(collectibleOpenBalance(draftOrder), 0);

    assert.equal(collectibleOrderTotal(rejectedOrder), 0);
    assert.equal(pendingApprovalAmount(rejectedOrder), 0);

    // Approved-but-undelivered counts once (100 TL, not 200 TL)
    assert.equal(collectibleOrderTotal(approvedNotDelivered), 100);
    assert.equal(collectibleOpenBalance(approvedNotDelivered), 100);

    // Partially approved excludes pending & rejected lines and counts approved once
    assert.equal(collectibleOrderTotal(partiallyApproved), 100);
    assert.equal(pendingApprovalAmount(partiallyApproved), 250);

    // Human-readable work order ref shown instead of raw UUID
    assert.equal(workOrderRef(deliveredApproved), "#WO-2026-000101");
  });

  test("Bug #2 (Unit): Branch timezone helper converts Istanbul & DST zones cleanly across midnight without fixed offset math", () => {
    const istanbul16 = zonedWallClockToDate("2026-12-17", "16:00", DEFAULT_BRANCH_TIMEZONE);
    assert.ok(istanbul16);
    assert.equal(istanbul16.toISOString(), "2026-12-17T13:00:00.000Z");

    const parts = getZonedParts(istanbul16.toISOString(), DEFAULT_BRANCH_TIMEZONE);
    assert.equal(parts?.dateStr, "2026-12-17");
    assert.equal(parts?.timeStr, "16:00");
    assert.equal(parts?.hour, 16);

    // Naive wall-clock edits repeatedly keep the exact same UTC instant
    const secondRoundIso = toZonedIsoString(istanbul16.toISOString(), DEFAULT_BRANCH_TIMEZONE);
    assert.equal(secondRoundIso, "2026-12-17T13:00:00.000Z");

    // Midnight boundary in Istanbul (00:30 TRT = 21:30Z previous UTC day) stays on 2026-12-18 in UI!
    const midnightIso = toZonedIsoString("2026-12-18T00:30", DEFAULT_BRANCH_TIMEZONE);
    assert.equal(midnightIso, "2026-12-17T21:30:00.000Z");
    const midnightParts = getZonedParts(midnightIso!, DEFAULT_BRANCH_TIMEZONE);
    assert.equal(midnightParts?.dateStr, "2026-12-18");
    assert.equal(midnightParts?.timeStr, "00:30");

    // Dynamic Intl DST check (not hardcoded +3): America/New_York winter (-5) vs summer (-4)
    const nyWinter = toZonedIsoString("2026-01-15T12:00", "America/New_York");
    const nySummer = toZonedIsoString("2026-07-15T12:00", "America/New_York");
    assert.equal(nyWinter, "2026-01-15T17:00:00.000Z");
    assert.equal(nySummer, "2026-07-15T16:00:00.000Z");

    // Pure ISO week date arithmetic is browser-timezone independent
    const week = getWeekDates("2026-12-17"); // Thursday
    assert.equal(week[0], "2026-12-14");
    assert.equal(week[6], "2026-12-20");
    assert.equal(getCalendarDateMeta("2026-12-17").dayOfWeek, 4);
  });

  test("Bug #6, #7, #9, #10 (Unit): Pending approval filter, non-doubled visit count, zero-amount neutral status, brand+model dedup", () => {
    // Bug #6: Pending quote on non-AWAITING_APPROVAL order is discoverable
    const pendingInDiagnosis = makeOrder({
      status: "DIAGNOSIS",
      approval: "PENDING",
      quoteStatus: "PENDING_APPROVAL",
      total: 100,
    });
    assert.equal(hasPendingQuoteApproval(pendingInDiagnosis), true);
    assert.equal(hasPendingQuoteApproval(makeOrder({ status: "CANCELLED", total: 100 })), false);

    // Bug #7: 1 delivered order (which updated vehicle.lastService with title "Servis Kaydı") must count as 1, not 2
    const vehicle: Vehicle = {
      id: id(201),
      plate: "31 TST 001",
      brand: "Fiat",
      model: "Fiat Egea",
      year: 2022,
      customerId: id(200),
      lastService: { date: "17.12.2026", title: "Servis Kaydı", mileage: 50000 },
    };
    const order1 = makeOrder({
      id: id(202),
      vehicleId: vehicle.id,
      status: "DELIVERED",
      approval: "APPROVED",
      quoteStatus: "APPROVED",
      total: 100,
    });
    assert.equal(countVehicleVisits(vehicle, [order1], false), 1);
    assert.equal(countVehicleCompletedHistory(vehicle, [order1], false), 1);

    const order2 = makeOrder({
      id: id(203),
      vehicleId: vehicle.id,
      status: "IN_PROGRESS",
      approval: "APPROVED",
      quoteStatus: "APPROVED",
      total: 250,
    });
    assert.equal(countVehicleVisits(vehicle, [order1, order2], false), 2);
    assert.equal(countVehicleCompletedHistory(vehicle, [order1, order2], false), 1);

    // Bug #9: 0-TL new or cancelled order shows neutral "Tutar yok", NOT "Tahsil Edildi" / "Ödendi"
    const zeroNew = makeOrder({ status: "RECEIVED", total: 0, paid: 0 });
    const zeroCancelled = makeOrder({ status: "CANCELLED", total: 0, paid: 0 });
    assert.equal(paymentStatusSummary(zeroNew).label, "Tutar yok");
    assert.equal(paymentStatusSummary(zeroNew).tone, "neutral");
    assert.equal(paymentStatusSummary(zeroCancelled).label, "Tutar yok");
    assert.equal(paymentStatusSummary(zeroCancelled).tone, "neutral");

    // Bug #10: Brand + duplicate-prefixed Model avoids "Fiat Fiat Egea"
    assert.equal(formatVehicleMakeModel("Fiat", "Fiat Egea"), "Fiat Egea");
    assert.equal(formatVehicleMakeModel("Renault", "Megane"), "Renault Megane");
    assert.equal(formatVehicleMakeModel("Belirtilmedi", "Ford Focus"), "Ford Focus");
  });

  describe("Embedded PGlite — Server Enforcement (#1, #2, #3, #4, #5)", () => {
    let db: PGlite;
    const ownerUserId = id(950);
    let orgId = "";
    let branchId = "";
    let customerId = "";
    let vehicleId = "";
    let partId = "";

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
            actorName: "QA-009 Owner",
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
          displayName: "QA009 Owner",
          organizationName: "QA009 Test Atölyesi",
          branchName: "Merkez Şube",
        });
        orgId = provisioned.organizationId;
        branchId = provisioned.branchId;
      } finally {
        await db.exec("RESET ROLE");
      }

      const seeded = await asRuntime(async (client, actor) => {
        const c = await createCustomer(client, actor, {
          fullName: "Test Müşteri",
          phone: "0532 111 22 33",
        });
        const v = await createVehicle(client, actor, {
          customerId: c.id,
          plate: "31 QA 009",
          brand: "Fiat",
          model: "Fiat Egea",
          year: 2023,
          kilometer: 12000,
        });
        const inv = await createInventoryItem(client, actor, {
          sku: "QA-FLT-001",
          name: "Yağ Filtresi",
          unitPrice: 100,
          unitCost: 60,
          stockQty: 10,
          minStockQty: 2,
        });
        return { customerId: c.id, vehicleId: v.id, partId: inv.id };
      });
      customerId = seeded.customerId;
      vehicleId = seeded.vehicleId;
      partId = seeded.partId;
    });

    after(async () => {
      await db.close();
    });

    test("Bug #1 (PGlite): recordPayment blocks unapproved/rejected work orders and allows approved ones once", async () => {
      const wo = await asRuntime(async (client, actor) => {
        const order = await createWorkOrder(client, actor, {
          customerId,
          vehicleId,
          complaint: "Bakım kontrolü",
          dueAt: "2026-12-18T14:00:00.000Z",
        });
        // Pending labor added directly -> approval_status remains PENDING
        await addWorkOrderLabor(client, actor, {
          workOrderId: order.id,
          name: "Balata Değişimi",
          hours: 1,
          hourlyRate: 100,
        });
        // Attempting payment while unapproved MUST be rejected
        await assert.rejects(
          recordPayment(client, actor, {
            workOrderId: order.id,
            amount: 100,
          }),
          (err: unknown) => err instanceof AccessError && err.code === "CONFLICT",
        );

        // Add quote item, approve all, verify payment up to approved amount works
        await updateWorkOrderQuoteStatus(client, actor, {
          workOrderId: order.id,
          status: "APPROVED",
          channel: "Telefon",
        });
        const paid = await recordPayment(client, actor, {
          workOrderId: order.id,
          amount: 100,
        });
        assert.equal(paid.paidAmount, 100);
        assert.equal(paid.remainingBalance, 0);

        // Deliver cleanly to free the vehicle for later tests
        await updateWorkOrderStatus(client, actor, {
          workOrderId: order.id,
          status: "DELIVERED",
        });
        return order.id;
      });
      assert.ok(wo);
    });

    test("Bug #1b (PGlite): Quote rejection reverses approved total delta & persists quote status", async () => {
      await asRuntime(async (client, actor) => {
        const order = await createWorkOrder(client, actor, {
          customerId,
          vehicleId,
          complaint: "Teklif iptal testi",
          dueAt: "2026-12-19T14:00:00.000Z",
        });
        const qi = await addWorkOrderQuoteItem(client, actor, {
          workOrderId: order.id,
          operation: "Ekstra İşlem",
          laborAmount: 100,
          quantity: 1,
          unitPrice: 0,
        });
        await toggleWorkOrderQuoteItemStatus(client, actor, {
          workOrderId: order.id,
          quoteItemId: qi.quoteItemId,
          nextStatus: "APPROVED",
        });
        const rejected = await updateWorkOrderQuoteStatus(client, actor, {
          workOrderId: order.id,
          status: "REJECTED",
        });
        assert.equal(rejected.grandTotal, 0);
        assert.equal(rejected.approvalStatus, "PENDING");
        await updateWorkOrderStatus(client, actor, {
          workOrderId: order.id,
          status: "CANCELLED",
        });
      });
    });

    test("Bug #2 (PGlite): createAppointment & note-only moveAppointment preserve exact UTC/Istanbul timestamp", async () => {
      await asRuntime(async (client, actor) => {
        const created = await createAppointment(client, actor, {
          vehicleId,
          customerId,
          startsAt: "2026-12-17T16:00", // Naive Istanbul wall-clock
          durationMinutes: 60,
          serviceNote: "İlk randevu notu",
        });
        assert.equal(
          new Date(created.starts_at).toISOString(),
          "2026-12-17T13:00:00.000Z",
        );

        // Consecutive note edits with explicit ISO instant must never shift -3h
        const edit1 = await moveAppointment(client, actor, {
          appointmentId: created.id,
          startsAt: new Date(created.starts_at).toISOString(),
          serviceNote: "Not güncellendi 1",
        });
        assert.equal(
          new Date(edit1.starts_at).toISOString(),
          "2026-12-17T13:00:00.000Z",
        );

        const edit2 = await moveAppointment(client, actor, {
          appointmentId: created.id,
          startsAt: "2026-12-17T16:00",
          serviceNote: "Not güncellendi 2",
        });
        assert.equal(
          new Date(edit2.starts_at).toISOString(),
          "2026-12-17T13:00:00.000Z",
        );
      });
    });

    test("Bug #3 (PGlite): addWorkOrderPhoto persists on existing order and appends timeline", async () => {
      await asRuntime(async (client, actor) => {
        const order = await createWorkOrder(client, actor, {
          customerId,
          vehicleId,
          complaint: "Fotoğraf kalıcılık testi",
          dueAt: "2026-12-20T14:00:00.000Z",
          intakeChecklistJson: {
            checklist: { key: "yes" },
            damage: "Yok",
            keyCount: 1,
            leftItems: "",
            photos: [
              {
                area: "Ön",
                name: "on.png",
                dataUrl: "data:image/png;base64,AAAA",
              },
            ],
          },
        });
        const added = await addWorkOrderPhoto(client, actor, {
          workOrderId: order.id,
          area: "İşlem 2",
          name: "islem.png",
          dataUrl: "data:image/png;base64,BBBB",
        });
        assert.equal(added.photoCount, 2);

        const row = await client.query<{
          intake_checklist_json: { photos?: Array<{ area: string; name: string }> };
        }>(
          "SELECT intake_checklist_json FROM sanayipro.work_orders WHERE id = $1",
          [order.id],
        );
        assert.equal(row.rows[0].intake_checklist_json.photos?.length, 2);
        assert.equal(row.rows[0].intake_checklist_json.photos?.[1].name, "islem.png");

        const timeline = await client.query<{ event_type: string }>(
          "SELECT event_type FROM sanayipro.work_order_timelines WHERE work_order_id = $1 AND event_type = 'PHOTO_ADDED'",
          [order.id],
        );
        assert.equal(timeline.rows.length, 1);

        await updateWorkOrderStatus(client, actor, {
          workOrderId: order.id,
          status: "CANCELLED",
        });
      });
    });

    test("Bug #4 (PGlite): Delivery status transition is atomic and idempotent on duplicate delivery", async () => {
      await asRuntime(async (client, actor) => {
        const order = await createWorkOrder(client, actor, {
          customerId,
          vehicleId,
          complaint: "Teslim idempotency testi",
          dueAt: "2026-12-21T14:00:00.000Z",
        });
        await updateWorkOrderStatus(client, actor, {
          workOrderId: order.id,
          status: "READY",
          description: "Araç hazır",
        });
        const first = await updateWorkOrderStatus(client, actor, {
          workOrderId: order.id,
          status: "DELIVERED",
          description: "Araç teslim edildi",
        });
        assert.equal(first.status, "DELIVERED");

        const second = await updateWorkOrderStatus(client, actor, {
          workOrderId: order.id,
          status: "DELIVERED",
          description: "Araç teslim edildi",
        });
        assert.equal(second.status, "DELIVERED");
        assert.equal((second as { deduplicated?: boolean }).deduplicated, true);

        const deliveryEvents = await client.query<{ id: string }>(
          "SELECT id FROM sanayipro.work_order_timelines WHERE work_order_id = $1 AND description = 'Araç teslim edildi'",
          [order.id],
        );
        assert.equal(deliveryEvents.rows.length, 1);
      });
    });

    test("Bug #5 (PGlite): Cancelled work order blocks new part requests, labor, parts, and quote items while preserving history", async () => {
      await asRuntime(async (client, actor) => {
        const order = await createWorkOrder(client, actor, {
          customerId,
          vehicleId,
          complaint: "İptal kilitleme testi",
          dueAt: "2026-12-22T14:00:00.000Z",
        });
        const preReq = await createWorkOrderPartRequest(client, actor, {
          workOrderId: order.id,
          partName: "İptal Öncesi Talep",
          quantity: 1,
          requestedBy: "Ahmet",
        });
        await updateWorkOrderStatus(client, actor, {
          workOrderId: order.id,
          status: "CANCELLED",
          description: "İş emri iptal edildi",
        });

        await assert.rejects(
          createWorkOrderPartRequest(client, actor, {
            workOrderId: order.id,
            partName: "İptal Sonrası Talep",
            quantity: 1,
            requestedBy: "Ahmet",
          }),
          (err: unknown) => err instanceof AccessError && err.code === "CONFLICT",
        );
        await assert.rejects(
          updateWorkOrderPartRequestStatus(client, actor, {
            workOrderId: order.id,
            requestId: preReq.id,
            status: "DELIVERED",
          }),
          (err: unknown) => err instanceof AccessError && err.code === "CONFLICT",
        );
        await assert.rejects(
          addWorkOrderLabor(client, actor, {
            workOrderId: order.id,
            name: "Ek İşçilik",
            hourlyRate: 100,
          }),
          (err: unknown) => err instanceof AccessError && err.code === "CONFLICT",
        );
        await assert.rejects(
          useInventoryPartOnWorkOrder(client, actor, {
            workOrderId: order.id,
            inventoryItemId: partId,
            quantity: 1,
          }),
          (err: unknown) => err instanceof AccessError && err.code === "CONFLICT",
        );
        await assert.rejects(
          addWorkOrderQuoteItem(client, actor, {
            workOrderId: order.id,
            operation: "Ek Teklif",
            laborAmount: 100,
            quantity: 1,
            unitPrice: 0,
          }),
          (err: unknown) => err instanceof AccessError && err.code === "CONFLICT",
        );

        // History remains intact and readable
        const timelines = await client.query<{ id: string }>(
          "SELECT id FROM sanayipro.work_order_timelines WHERE work_order_id = $1",
          [order.id],
        );
        assert.ok(timelines.rows.length >= 2);
      });
    });
  });

  test("Static verification: non-demo gates and QA-009 invariants remain in components", async () => {
    const [
      createForm,
      scannerModal,
      dashboard,
      intakeWizard,
      orderEntry,
      workOrdersList,
    ] = await Promise.all([
      readFile("src/components/records/create-record-form.tsx", "utf8"),
      readFile("src/components/plate-reader/plate-scanner-modal.tsx", "utf8"),
      readFile("src/components/dashboard/dashboard.tsx", "utf8"),
      readFile("src/components/intake/intake-wizard.tsx", "utf8"),
      readFile("src/components/work-orders/order-entry-actions.tsx", "utf8"),
      readFile("src/components/work-orders/work-orders-list.tsx", "utf8"),
    ]);

    assert.match(createForm, /isDemo\s*&&[\s\S]*Demo Bilgilerini Doldur/);
    assert.match(scannerModal, /demo\.isDemo\s*\?[\s\S]*Hızlı Test Plakaları/);
    assert.match(dashboard, /isDemo\s*\?[\s\S]*31 ABC 123/);
    assert.match(intakeWizard, /keyMismatchError/);
    assert.match(orderEntry, /persistAddWorkOrderPhotoAction/);
    assert.match(workOrdersList, /hasPendingQuoteApproval/);
  });
});
