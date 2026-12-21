"use server";

import { revalidatePath } from "next/cache";
import {
  loadTenantWorkspaceSnapshot,
  serverAddWorkOrderLabor,
  serverAddWorkOrderNote,
  serverAddWorkOrderPhoto,
  serverAddWorkOrderQuoteItem,
  serverAdjustInventoryStock,
  serverAssignTechnician,
  serverAttachFaultRecordToWorkOrder,
  serverCreateAppointment,
  serverCreateCustomer,
  serverCreateCustomerAndVehicle,
  serverCreateInventoryItem,
  serverCreateStaffMember,
  serverCreateWorkOrder,
  serverCreateWorkOrderBundle,
  serverCreateWorkOrderPartRequest,
  serverDeleteAppointment,
  serverDeleteCustomer,
  serverDeleteVehicle,
  serverMoveAppointment,
  serverRecordExpenseOrRefund,
  serverRecordFaultSearch,
  serverRecordPayment,
  serverReplaceCustomerVehicle,
  serverToggleVehicleActive,
  serverToggleWorkOrderQuoteItemStatus,
  serverUpdateCustomer,
  serverUpdateStaffMember,
  serverUpdateVehicle,
  serverUpdateWorkOrderDetails,
  serverUpdateWorkOrderPartRequestStatus,
  serverUpdateWorkOrderQuoteStatus,
  serverUpdateWorkOrderStatus,
  serverUpsertSupplier,
  serverUseInventoryPart,
  type ServerWorkspaceSnapshot,
} from "@/server/operations-dal";
import { AccessError, backendConfigured, checkRateLimit } from "@/server/security";
import { readLocalSession } from "@/server/local-auth";
import { isTechnicianRole } from "@/server/role-check";
import { getVerifiedUser } from "@/server/auth";
import { getTenantContext } from "@/server/tenant";
import { createAuthClient } from "@/server/supabase";
import { CRAFTSMAN_BRANCHES } from "@/lib/branch-profiles";

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; code: string; error: string };

const BACKEND_MISSING_ERROR =
  "Sunucu veritabanı bağlantısı yapılandırılmamış. Gerçek işletme verileri tarayıcıya kaydedilmez.";

const TECHNICIAN_BLOCKED_ACTIONS = new Set([
  "finance.payment",
  "finance.expense",
  "team.create",
  "team.update",
  "inventory.create",
  "inventory.adjust",
  "supplier.upsert",
]);

async function runAuthorizedAction<T>(
  actionName: string,
  work: () => Promise<T>,
): Promise<ActionResult<T>> {
  const localSession = await readLocalSession();
  if (
    localSession &&
    isTechnicianRole(localSession.role) &&
    TECHNICIAN_BLOCKED_ACTIONS.has(actionName)
  ) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bu işlem için işletme sahibi veya yönetici yetkisi gerekir.",
    };
  }
  if (!backendConfigured()) {
    return {
      ok: false,
      code: "CONFIGURATION",
      error: BACKEND_MISSING_ERROR,
    };
  }
  try {
    checkRateLimit(`action:${actionName}`, 60, 60_000);
    const data = await work();
    revalidatePath("/app");
    return { ok: true, data };
  } catch (err) {
    if (err instanceof AccessError) {
      return {
        ok: false,
        code: err.code,
        error:
          err.message && err.message !== err.code
            ? err.message
            : "İşlem yetki veya doğrulama nedeniyle reddedildi.",
      };
    }
    return {
      ok: false,
      code: "UNAVAILABLE",
      error: "Sunucu işlemi tamamlanamadı. Lütfen bağlantınızı kontrol edin.",
    };
  }
}

export async function fetchTenantWorkspaceAction(): Promise<
  ActionResult<ServerWorkspaceSnapshot>
> {
  return runAuthorizedAction("workspace.read", () =>
    loadTenantWorkspaceSnapshot(),
  );
}

export async function persistCustomerAndVehicleAction(input: {
  customerId?: string;
  fullName?: string;
  phone?: string;
  email?: string;
  plate: string;
  brand: string;
  model: string;
  year?: number | null;
  kilometer?: number | null;
  fuelType?: string | null;
}) {
  return runAuthorizedAction("customer_vehicle.create", () =>
    serverCreateCustomerAndVehicle(input),
  );
}

export async function persistWorkOrderAction(input: {
  customerId: string;
  vehicleId: string;
  primaryTechnicianId?: string | null;
  complaint: string;
  diagnosis?: string;
  intakeKilometer?: number | null;
  fuelLevel?: number | null;
  intakeChecklistJson?: Record<string, unknown> | null;
  dueAt?: string | null;
}) {
  return runAuthorizedAction("work_order.create", () =>
    serverCreateWorkOrder(input),
  );
}

export async function persistWorkOrderBundleAction(input: {
  id?: string;
  customerId: string;
  vehicleId: string;
  primaryTechnicianId?: string | null;
  complaint: string;
  diagnosis?: string;
  intakeKilometer?: number | null;
  fuelLevel?: number | null;
  damage?: string;
  keyCount?: number;
  leftItems?: string;
  inspection?: Record<string, string>;
  checklist?: Record<string, "yes" | "no" | "na">;
  photos?: readonly { area: string; name: string; dataUrl: string }[];
  dueAt?: string | null;
  plannedOperations?: readonly string[];
  initialNote?: string;
  authorName?: string;
}) {
  return runAuthorizedAction("work_order.create_bundle", () =>
    serverCreateWorkOrderBundle(input),
  );
}

export async function persistAssignTechnicianAction(input: {
  workOrderId: string;
  staffMemberId: string;
}) {
  return runAuthorizedAction("work_order.assign", () =>
    serverAssignTechnician(input),
  );
}

export async function persistWorkOrderStatusAction(input: {
  workOrderId: string;
  status: string;
  description?: string;
}) {
  return runAuthorizedAction("work_order.status", () =>
    serverUpdateWorkOrderStatus(input),
  );
}

export async function persistWorkOrderNoteAction(input: {
  workOrderId: string;
  content: string;
  authorName?: string;
}) {
  return runAuthorizedAction("work_order.note", () =>
    serverAddWorkOrderNote(input),
  );
}

export async function persistAppointmentAction(input: {
  id?: string;
  vehicleId: string;
  customerId?: string | null;
  staffMemberId?: string | null;
  startsAt: string;
  durationMinutes?: number;
  serviceNote: string;
  status?: string;
}) {
  return runAuthorizedAction("appointment.create", () =>
    serverCreateAppointment(input),
  );
}

export async function persistMoveAppointmentAction(input: {
  appointmentId: string;
  startsAt: string;
  durationMinutes?: number;
  staffMemberId?: string | null;
  status?: string;
  serviceNote?: string;
}) {
  return runAuthorizedAction("appointment.move", () =>
    serverMoveAppointment(input),
  );
}

export async function persistUseInventoryPartAction(input: {
  workOrderId: string;
  inventoryItemId: string;
  quantity: number;
  note?: string;
}) {
  return runAuthorizedAction("inventory.use_part", () =>
    serverUseInventoryPart(input),
  );
}

export async function persistCreateInventoryItemAction(input: {
  id?: string;
  supplierId?: string | null;
  sku: string;
  name: string;
  stockQty: number;
  minStockQty?: number;
  unitPrice: number;
  unitCost: number;
}) {
  return runAuthorizedAction("inventory.create", () =>
    serverCreateInventoryItem(input),
  );
}

export async function persistWorkOrderLaborAction(input: {
  workOrderId: string;
  name: string;
  hours?: number;
  hourlyRate: number;
}) {
  return runAuthorizedAction("work_order.labor", () =>
    serverAddWorkOrderLabor(input),
  );
}

export async function persistPaymentAction(input: {
  workOrderId: string;
  amount: number;
  paymentMethod?: string;
  referenceNo?: string;
  note?: string;
}) {
  return runAuthorizedAction("finance.payment", () =>
    serverRecordPayment(input),
  );
}

export async function persistFaultSearchAction(input: {
  dtcCode: string;
  vehicleId?: string | null;
  vehiclePlate?: string;
  vehicleModel?: string;
  technicianNotes?: string;
}) {
  return runAuthorizedAction("fault.search", () =>
    serverRecordFaultSearch(input),
  );
}

export async function persistCreateStaffAction(input: {
  id?: string;
  userId?: string | null;
  fullName: string;
  roleTitle?: string;
  specialty?: string;
  phone?: string;
  email?: string;
}) {
  return runAuthorizedAction("team.create", () =>
    serverCreateStaffMember(input),
  );
}

export async function persistCreateCustomerAction(input: {
  id?: string;
  fullName: string;
  phone: string;
  email?: string;
  notes?: string;
}) {
  return runAuthorizedAction("customer.create", () =>
    serverCreateCustomer(input),
  );
}

export async function persistUpdateCustomerAction(input: {
  customerId: string;
  fullName: string;
  phone: string;
  email?: string | null;
  notes?: string | null;
}) {
  return runAuthorizedAction("customer.update", () =>
    serverUpdateCustomer(input),
  );
}

export async function persistDeleteCustomerAction(input: { customerId: string }) {
  return runAuthorizedAction("customer.delete", () =>
    serverDeleteCustomer(input),
  );
}

export async function persistUpdateVehicleAction(input: {
  vehicleId: string;
  plate: string;
  brand?: string;
  model: string;
  year?: number | null;
  kilometer?: number | null;
  fuelType?: string | null;
  active?: boolean;
}) {
  return runAuthorizedAction("vehicle.update", () =>
    serverUpdateVehicle(input),
  );
}

export async function persistToggleVehicleActiveAction(input: {
  vehicleId: string;
  active: boolean;
}) {
  return runAuthorizedAction("vehicle.toggle_active", () =>
    serverToggleVehicleActive(input),
  );
}

export async function persistReplaceCustomerVehicleAction(input: {
  customerId: string;
  oldVehicleId: string;
  newVehicleId?: string;
  plate: string;
  brand: string;
  model: string;
  year?: number | null;
  kilometer?: number | null;
  fuelType?: string | null;
}) {
  return runAuthorizedAction("vehicle.replace", () =>
    serverReplaceCustomerVehicle(input),
  );
}

export async function persistDeleteVehicleAction(input: { vehicleId: string }) {
  return runAuthorizedAction("vehicle.delete", () =>
    serverDeleteVehicle(input),
  );
}

export async function persistDeleteAppointmentAction(input: {
  appointmentId: string;
}) {
  return runAuthorizedAction("appointment.delete", () =>
    serverDeleteAppointment(input),
  );
}

export async function persistUpdateWorkOrderDetailsAction(input: {
  workOrderId: string;
  diagnosis?: string;
  complaint?: string;
  dueAt?: string | null;
  approvalStatus?: string;
}) {
  return runAuthorizedAction("work_order.update", () =>
    serverUpdateWorkOrderDetails(input),
  );
}

export async function persistAddWorkOrderPhotoAction(input: {
  workOrderId: string;
  area?: string;
  name: string;
  dataUrl: string;
}) {
  return runAuthorizedAction("work_order.add_photo", () =>
    serverAddWorkOrderPhoto(input),
  );
}

export async function persistAddWorkOrderQuoteItemAction(input: {
  workOrderId: string;
  itemId?: string;
  operation: string;
  laborAmount: number;
  inventoryItemId?: string | null;
  partName?: string | null;
  quantity: number;
  unitPrice: number;
  note?: string | null;
}) {
  return runAuthorizedAction("quote.add_item", () =>
    serverAddWorkOrderQuoteItem(input),
  );
}

export async function persistUpdateWorkOrderQuoteStatusAction(input: {
  workOrderId: string;
  status: string;
  channel?: string;
}) {
  return runAuthorizedAction("quote.update_status", () =>
    serverUpdateWorkOrderQuoteStatus(input),
  );
}

export async function persistToggleWorkOrderQuoteItemStatusAction(input: {
  workOrderId: string;
  quoteItemId: string;
  nextStatus: "APPROVED" | "REJECTED";
}) {
  return runAuthorizedAction("quote.toggle_item", () =>
    serverToggleWorkOrderQuoteItemStatus(input),
  );
}

export async function persistCreateWorkOrderPartRequestAction(input: {
  id?: string;
  workOrderId: string;
  inventoryItemId?: string | null;
  partName: string;
  quantity: number;
  requestedBy: string;
  note?: string | null;
}) {
  return runAuthorizedAction("work_order.part_request_create", () =>
    serverCreateWorkOrderPartRequest(input),
  );
}

export async function persistUpdateWorkOrderPartRequestStatusAction(input: {
  workOrderId: string;
  requestId: string;
  status: string;
}) {
  return runAuthorizedAction("work_order.part_request_status", () =>
    serverUpdateWorkOrderPartRequestStatus(input),
  );
}

export async function persistAttachFaultToWorkOrderAction(input: {
  workOrderId: string;
  dtcCode: string;
  titleTr: string;
  checklist: string[];
}) {
  return runAuthorizedAction("work_order.attach_fault", () =>
    serverAttachFaultRecordToWorkOrder(input),
  );
}

export async function persistAdjustInventoryStockAction(input: {
  inventoryItemId: string;
  mode: "entry" | "out" | "count";
  quantity: number;
  unitCost?: number;
  unitPrice?: number;
  note?: string;
}) {
  return runAuthorizedAction("inventory.adjust", () =>
    serverAdjustInventoryStock(input),
  );
}

export async function persistUpsertSupplierAction(input: {
  id?: string;
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
}) {
  return runAuthorizedAction("supplier.upsert", () =>
    serverUpsertSupplier(input),
  );
}

export async function persistRecordExpenseOrRefundAction(input: {
  id?: string;
  workOrderId?: string | null;
  kind: "expense" | "refund";
  title: string;
  amount: number;
  category?: string;
  note?: string;
}) {
  return runAuthorizedAction("finance.expense", () =>
    serverRecordExpenseOrRefund(input),
  );
}

export async function persistUpdateStaffAction(input: {
  staffId: string;
  fullName: string;
  roleTitle?: string;
  specialty?: string;
  phone?: string;
  email?: string;
  active?: boolean;
}) {
  return runAuthorizedAction("team.update", () =>
    serverUpdateStaffMember(input),
  );
}

const ALLOWED_TRADE_NAMES = new Set<string>(CRAFTSMAN_BRANCHES.map((b) => b.name));
const ALLOWED_SETTING_KEYS = new Set<string>([
  "business",
  "trade",
  "phone",
  "address",
  "dortyol",
  "iskenderun",
  "currency",
  "minimum",
  "fuel",
  "notifications",
  "workflow",
  "userRole",
  "checklist",
  "vat",
]);

export async function persistBusinessSettingsAction(
  input: Record<string, string>,
): Promise<ActionResult<{ settings: Record<string, string> }>> {
  const sanitized: Record<string, string> = {};
  for (const [k, v] of Object.entries(input ?? {})) {
    if (!ALLOWED_SETTING_KEYS.has(k) || typeof v !== "string") continue;
    const trimmed = v.trim().slice(0, 250);
    if (k === "trade" && trimmed && !ALLOWED_TRADE_NAMES.has(trimmed)) {
      return {
        ok: false,
        code: "VALIDATION",
        error: "Geçersiz işletme branşı seçildi.",
      };
    }
    sanitized[k] = trimmed;
  }

  const localSession = await readLocalSession();
  if (localSession && !backendConfigured()) {
    if (isTechnicianRole(localSession.role)) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Bu işlem için işletme sahibi veya yönetici yetkisi gerekir.",
      };
    }
    return { ok: true, data: { settings: sanitized } };
  }

  if (!backendConfigured()) {
    return {
      ok: false,
      code: "CONFIGURATION",
      error: BACKEND_MISSING_ERROR,
    };
  }

  try {
    checkRateLimit("action:settings.save", 60, 60_000);
    const tenant = await getTenantContext();
    if (tenant.roleCode === "technician" || isTechnicianRole(tenant.roleName)) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "İşletme ayarları yalnızca İşletme Sahibi veya yönetici tarafından kaydedilebilir.",
      };
    }
    const verifiedUser = await getVerifiedUser();
    const existingMeta =
      verifiedUser.user_metadata && typeof verifiedUser.user_metadata === "object"
        ? (verifiedUser.user_metadata as Record<string, unknown>)
        : {};
    const prevSettings =
      existingMeta.business_settings &&
      typeof existingMeta.business_settings === "object"
        ? Object.fromEntries(
            Object.entries(existingMeta.business_settings as Record<string, unknown>).filter(
              ([k, val]) => ALLOWED_SETTING_KEYS.has(k) && typeof val === "string",
            ),
          ) as Record<string, string>
        : {};
    const mergedSettings: Record<string, string> = {
      ...prevSettings,
      ...sanitized,
    };

    const client = await createAuthClient(true);
    const { error } = await client.auth.updateUser({
      data: {
        ...existingMeta,
        business_settings: mergedSettings,
        ...(mergedSettings.trade ? { business_trade: mergedSettings.trade } : {}),
      },
    });
    if (error) {
      return {
        ok: false,
        code: "UNAVAILABLE",
        error: "Ayarlar sunucuya kaydedilemedi. Lütfen tekrar deneyin.",
      };
    }
    revalidatePath("/app");
    revalidatePath("/app/settings");
    return { ok: true, data: { settings: mergedSettings } };
  } catch (err) {
    if (err instanceof AccessError) {
      return {
        ok: false,
        code: err.code,
        error:
          err.message && err.message !== err.code
            ? err.message
            : "Ayarlar yetki veya doğrulama nedeniyle kaydedilemedi.",
      };
    }
    return {
      ok: false,
      code: "UNAVAILABLE",
      error: "Ayarlar kaydedilirken beklenmeyen bir sunucu hatası oluştu.",
    };
  }
}

