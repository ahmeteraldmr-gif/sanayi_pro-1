import test from "node:test";
import assert from "node:assert/strict";
import { extractBestTurkishPlate } from "../../src/lib/plate-ocr-parser";
import { canAccessModuleWithRole, isTechnicianRole } from "../../src/server/role-check";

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
