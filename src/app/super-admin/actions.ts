"use server";

import { verifyPlatformAdmin } from "@/server/authorization";
import { localCreateBusinessAccount } from "@/server/local-auth";
import { backendConfigured, localAuthEnabled } from "@/server/security";
import { createAuthClient } from "@/server/supabase";

export type CreateSuperAdminBusinessInput = {
  organizationName: string;
  ownerName: string;
  branchName?: string;
  loginEmail: string;
  tempPassword: string;
  packageId?: string;
  startDate?: string;
  days?: number;
};

export type CreateSuperAdminBusinessResult =
  | {
      ok: true;
      data: {
        organizationId: string;
        branchId: string;
        userId: string;
        loginEmail: string;
        branchName: string;
        startDate: string;
        endDate: string;
      };
    }
  | { ok: false; error: string };

export async function createSuperAdminBusinessAction(
  input: CreateSuperAdminBusinessInput,
): Promise<CreateSuperAdminBusinessResult> {
  if (backendConfigured()) {
    try {
      const supabase = await createAuthClient();
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user || data.user.is_anonymous) {
        return {
          ok: false,
          error: "Bu işlem için yetkili Platform Süper Admin oturumu gereklidir.",
        };
      }
      await verifyPlatformAdmin(data.user.id);
    } catch {
      return {
        ok: false,
        error: "Süper Admin yetkisi doğrulanamadı.",
      };
    }

    return {
      ok: false,
      error:
        "Gerçek backend modunda şifreyle doğrudan kullanıcı hesabı açma desteklenmiyor. Yeni işletmeler /register ekranından kendi hesabıyla kayıt oluşturmalıdır.",
    };
  }

  if (!localAuthEnabled()) {
    return {
      ok: false,
      error: "Bu ortamda işletme hesabı oluşturma yapılandırılmamış.",
    };
  }

  return localCreateBusinessAccount({
    organizationName: input.organizationName,
    ownerName: input.ownerName,
    branchName: input.branchName,
    email: input.loginEmail,
    tempPassword: input.tempPassword,
    packageId: input.packageId,
    startDate: input.startDate,
    days: input.days,
  });
}
