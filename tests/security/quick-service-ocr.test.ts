import test from "node:test";
import assert from "node:assert/strict";
import { extractBestTurkishPlate } from "../../src/lib/plate-ocr-parser";
import { normalizeScannedPlate } from "../../src/lib/plate-recognition";
import { selectBestOcrPassMatch } from "../../src/lib/plate-ocr-engine";
import {
  collectibleOpenBalance,
  collectibleOrderTotal,
  pendingApprovalAmount,
  summarizeOrderProfit,
  type WorkOrder,
} from "../../src/lib/demo-data";
import { canAccessModuleWithRole, isTechnicianRole } from "../../src/server/role-check";
import { resolveTenantSubscription, type PlatformBusiness } from "../../src/lib/super-admin-data";

test("Turkish plate OCR post-processor extracts valid plate from noisy TR text", () => {
  const res1 = extractBestTurkishPlate("TR\n34 KRL 89\nSANAYIPRO", 91);
  assert.equal(res1.isValidTurkishPlate, true);
  assert.equal(res1.bestResult.cleanedPlate, "34 KRL 89");

  const res2 = extractBestTurkishPlate("1R 06 SAN 456", 88);
  assert.equal(res2.isValidTurkishPlate, true);
  assert.equal(res2.bestResult.cleanedPlate, "06 SAN 456");

  const res3 = extractBestTurkishPlate("HATAY SERVIS\n31 ABC 123\n2026", 85);
  assert.equal(res3.isValidTurkishPlate, true);
  assert.equal(res3.bestResult.cleanedPlate, "31 ABC 123");
});

test("Turkish plate OCR post-processor handles positional O/0 and I/1 confusion", () => {
  const res = extractBestTurkishPlate("O6 AB I23", 80);
  assert.equal(res.isValidTurkishPlate, true);
  assert.equal(res.bestResult.cleanedPlate, "06 AB 123");
});

test("Turkish plate OCR preserves 31 QAT 2298 / 31 ABC 298 and refuses to fabricate 04 T 2298 when prefix is unclear", () => {
  const exact1 = extractBestTurkishPlate("TR 31 QAT 2298", 88);
  assert.equal(exact1.isValidTurkishPlate, true);
  assert.equal(exact1.bestResult.cleanedPlate, "31 QAT 2298");
  assert.equal(exact1.bestResult.isAmbiguous, false);

  const gluedTr = extractBestTurkishPlate("TR31 QA T 2298", 86);
  assert.equal(gluedTr.isValidTurkishPlate, true);
  assert.equal(gluedTr.bestResult.cleanedPlate, "31 QAT 2298");

  const splitLines = extractBestTurkishPlate("31\nQAT 2298", 84);
  assert.equal(splitLines.isValidTurkishPlate, true);
  assert.equal(splitLines.bestResult.cleanedPlate, "31 QAT 2298");

  const exact2 = extractBestTurkishPlate("TR 31 ABC 298", 90);
  assert.equal(exact2.isValidTurkishPlate, true);
  assert.equal(exact2.bestResult.cleanedPlate, "31 ABC 298");
  assert.equal(exact2.bestResult.isAmbiguous, false);

  // Missing province digits ("QAT 2298" / "QA T 2298") must NEVER coerce Q->0, A->4 to "04 T 2298"
  for (const noisy of ["QAT 2298", "QA T 2298", "TR\nQAT 2298", "T R QAT 2298"]) {
    const parsed = extractBestTurkishPlate(noisy, 82);
    assert.equal(parsed.isValidTurkishPlate, false);
    assert.notEqual(parsed.bestResult.cleanedPlate, "04 T 2298");
    assert.equal(parsed.bestResult.isAmbiguous, true);
  }

  const normalizedNoisy = normalizeScannedPlate("QAT 2298");
  assert.notEqual(normalizedNoisy.cleanedPlate, "04 T 2298");
  assert.equal(normalizedNoisy.isAmbiguous, true);

  // Multi-pass selector prefers unambiguous read over ambiguous pass and flags unresolved disagreement
  const consensus = selectBestOcrPassMatch([
    {
      bestResult: { rawText: "O6 QAT 2298", cleanedPlate: "06 QAT 2298", confidence: 0.72, isAmbiguous: true },
      isValidTurkishPlate: true,
      candidates: ["06 QAT 2298"],
    },
    {
      bestResult: { rawText: "31 QAT 2298", cleanedPlate: "31 QAT 2298", confidence: 0.9, isAmbiguous: false },
      isValidTurkishPlate: true,
      candidates: ["31 QAT 2298"],
    },
  ]);
  assert.equal(consensus.bestResult.cleanedPlate, "31 QAT 2298");
  assert.equal(consensus.bestResult.isAmbiguous, false);
});

test("Order profit summary distinguishes unapproved (Onay bekliyor), approved, and cancelled orders", () => {
  const baseOrder: WorkOrder = {
    id: "wo-profit-1",
    orderNumber: "WO-2026-PR01",
    branchId: "dortyol",
    customerId: "c1",
    vehicleId: "v1",
    assigneeIds: ["s1"],
    technicianId: "s1",
    status: "IN_PROGRESS",
    approval: "PENDING",
    approvalChannel: "Atölye",
    quoteStatus: "DRAFT",
    quoteRevision: 0,
    quoteItems: [],
    complaint: "Bakım",
    diagnosis: "",
    intakeMileage: null,
    fuel: null,
    labor: [{ id: "l1", name: "İşçilik", amount: 100 }],
    dueAt: "2026-12-23T10:00:00+03:00",
    updatedLabel: "Az önce",
    stageDuration: "0 dk",
    total: 100,
    paid: 0,
    additionalCosts: 0,
    notes: [],
    parts: [],
    timeline: [],
    createdAt: "2026-12-22T10:00:00+03:00",
  };

  // 1. Unapproved 100 TL labor
  assert.equal(collectibleOrderTotal(baseOrder), 0);
  assert.equal(collectibleOpenBalance(baseOrder), 0);
  assert.equal(pendingApprovalAmount(baseOrder), 100);
  const unapproved = summarizeOrderProfit(baseOrder);
  assert.equal(unapproved.included, true);
  assert.equal(unapproved.approvalState, "PENDING");
  assert.equal(unapproved.approvalLabel, "Onay bekliyor");
  assert.equal(unapproved.confirmedTotal, 0);
  assert.equal(unapproved.pendingTotal, 100);
  assert.equal(unapproved.confirmedGross, 0);
  assert.equal(unapproved.projectedGross, 100);

  // 2. Approved 100 TL labor
  const approvedOrder: WorkOrder = {
    ...baseOrder,
    approval: "APPROVED",
    quoteStatus: "APPROVED",
    quoteRevision: 1,
    parts: [{ id: "p1", name: "Filtre", quantity: 1, price: 0, historicCost: 25, state: "CONSUMED" }],
  };
  assert.equal(collectibleOrderTotal(approvedOrder), 100);
  const approved = summarizeOrderProfit(approvedOrder);
  assert.equal(approved.included, true);
  assert.equal(approved.approvalState, "APPROVED");
  assert.equal(approved.approvalLabel, "Onaylı");
  assert.equal(approved.confirmedTotal, 100);
  assert.equal(approved.pendingTotal, 0);
  assert.equal(approved.cost, 25);
  assert.equal(approved.confirmedGross, 75);

  // 3. Cancelled order is excluded completely
  const cancelledOrder: WorkOrder = {
    ...baseOrder,
    status: "CANCELLED",
  };
  const cancelled = summarizeOrderProfit(cancelledOrder);
  assert.equal(cancelled.included, false);
  assert.equal(cancelled.confirmedTotal, 0);
  assert.equal(cancelled.pendingTotal, 0);
  assert.equal(cancelled.confirmedGross, 0);
});

test("Technician role detection & restricted module authorization", () => {
  assert.equal(isTechnicianRole("Atölye Ustası"), true);
  assert.equal(isTechnicianRole("Teknisyen"), true);
  assert.equal(isTechnicianRole("Kullanıcı", "technician"), true);
  assert.equal(isTechnicianRole("İşletme Sahibi", "owner"), false);

  assert.equal(
    canAccessModuleWithRole({
      roleName: "Atölye Ustası",
      requiredPermissions: ["finance.read"],
    }),
    false,
  );
  assert.equal(
    canAccessModuleWithRole({
      roleName: "Teknisyen",
      roleCode: "technician",
      permissions: ["customers.read", "vehicles.read", "work_orders.read", "work_orders.write"],
      requiredPermissions: ["team.read"],
    }),
    false,
  );
  assert.equal(
    canAccessModuleWithRole({
      roleName: "İşletme Sahibi",
      roleCode: "owner",
      permissions: ["finance.read", "team.read", "inventory.read", "suppliers.read"],
      requiredPermissions: ["finance.read"],
    }),
    true,
  );
  assert.equal(
    canAccessModuleWithRole({
      roleName: "Danışman",
      roleCode: "advisor",
      permissions: ["customers.read", "work_orders.read"],
      requiredPermissions: ["finance.read"],
    }),
    false,
  );
});

test("Subscription resolver uses real tenant license (active, expired, none) and rejects foreign Ahmet Yilmaz fallback", () => {
  const otherOrgRecord: PlatformBusiness = {
    id: "biz-other",
    organizationId: "00000000-0000-4000-8000-000000000099",
    name: "Başka İşletme",
    ownerName: "Ahmet Yılmaz",
    phone: "",
    email: "",
    address: "",
    city: "",
    district: "",
    packageId: "pkg-pro",
    packageName: "Pro Paket",
    startDate: "2026-10-01",
    endDate: "2026-11-01",
    isSuspended: false,
    loginEmail: "",
    createdAt: "2026-10-01",
    paymentPending: false,
  };

  // 1. Account WITHOUT subscription record (even if selected_plan & other local record exist)
  const noneSub = resolveTenantSubscription({
    activeTenantInfo: {
      organizationId: "00000000-0000-4000-8000-000000000111",
      organizationName: "Yeni Test Servisi",
      displayName: "QA Ekran Testi",
      createdAt: "2026-12-22T09:00:00.000Z",
      plan: "profesyonel",
    },
    localBusinesses: [otherOrgRecord],
    serverBackendReady: false,
    referenceDateStr: "2026-12-22",
  });
  assert.equal(noneSub.status, "NONE");
  assert.equal(noneSub.packageName, undefined);
  assert.equal(noneSub.endDate, undefined);
  assert.equal(noneSub.remainingDays, undefined);
  assert.equal(noneSub.ownerName, "QA Ekran Testi");

  // 2. Active account (end date 45 days in future)
  const activeSub = resolveTenantSubscription({
    activeTenantInfo: {
      organizationId: "00000000-0000-4000-8000-000000000222",
      organizationName: "Aktif Oto Servis",
      displayName: "Mehmet Demir",
      createdAt: "2026-12-01T09:00:00.000Z",
      plan: "profesyonel",
      subscriptionStartDate: "2026-12-01",
      subscriptionEndDate: "2027-02-05",
    },
    serverBackendReady: true,
    referenceDateStr: "2026-12-22",
  });
  assert.equal(activeSub.status, "ACTIVE");
  assert.equal(activeSub.remainingDays, 45);
  assert.equal(activeSub.packageName, "Pro Paket");
  assert.equal(activeSub.ownerName, "Mehmet Demir");
  assert.equal(activeSub.startDate, "2026-12-01");
  assert.equal(activeSub.endDate, "2027-02-05");

  // 3. Expired account (end date 2026-11-01 when today is 2026-12-22 -> must be EXPIRED, NOT 30 days)
  const expiredSub = resolveTenantSubscription({
    activeTenantInfo: {
      organizationId: "00000000-0000-4000-8000-000000000333",
      organizationName: "Süresi Dolan Servis",
      displayName: "Ayşe Kaya",
      plan: "baslangic",
      subscriptionStartDate: "2026-10-01",
      subscriptionEndDate: "2026-11-01",
    },
    serverBackendReady: true,
    referenceDateStr: "2026-12-22",
  });
  assert.equal(expiredSub.status, "EXPIRED");
  assert.ok((expiredSub.remainingDays ?? 0) < 0);
  assert.equal(expiredSub.ownerName, "Ayşe Kaya");
  assert.equal(expiredSub.packageName, "Başlangıç Paketi");
});
