import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AuthFrame } from "@/components/auth/auth-frame";
import { Button } from "@/components/ui/button";
import { getVerifiedUser } from "@/server/auth";
import { getTenantChoices } from "@/server/tenant";
import { AccessError, type TenantContext } from "@/server/security";
import { selectTenantAction, completeInterruptedOnboardingAction, signOutAction } from "../actions";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "İşletme ve Şube | SanayiPro",
  robots: { index: false, follow: false },
};
export default async function TenantPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; setupError?: string }>;
}) {
  let verifiedUser;
  try {
    verifiedUser = await getVerifiedUser();
  } catch (error) {
    redirect(
      error instanceof AccessError && error.code === "CONFIGURATION"
        ? "/login?setup=required"
        : "/login",
    );
  }
  const { denied, setupError } = await searchParams;
  const meta = (verifiedUser.user_metadata ?? {}) as Record<string, unknown>;
  const defaultDisplayName =
    typeof meta.display_name === "string" ? meta.display_name : "";
  const defaultOrgName =
    typeof meta.organization_name === "string" ? meta.organization_name : "";
  const defaultBranchName =
    typeof meta.branch_name === "string" ? meta.branch_name : "";
  let choices: TenantContext[] = [];
  let unavailable = false;
  try {
    choices = await getTenantChoices();
  } catch {
    unavailable = true;
  }
  return (
    <AuthFrame>
      <p className="eyebrow">YETKİLİ ÇALIŞMA ALANLARI</p>
      <h1>İşletme ve şube seçin.</h1>
      <p>
        Yalnızca aktif üyeliğiniz ve uygulama erişim izniniz olan şubeler
        gösterilir.
      </p>
      {denied && (
        <p className="auth-error" role="alert">
          Bu işletme ve şube için erişim doğrulanamadı.
        </p>
      )}
      {setupError && (
        <p className="auth-error" role="alert">
          {setupError === "missing"
            ? "Lütfen ad soyad, işletme adı ve şube adı alanlarını doldurun."
            : setupError === "config"
              ? "Sunucu kurulum servisi henüz yapılandırılmamış."
              : "İşletme kurulumu şu anda tamamlanamıyor. Veritabanı ve migration durumunu kontrol edip tekrar deneyin."}
        </p>
      )}
      {unavailable ? (
        <div className="auth-setup">
          Yetki bilgilerine şu anda ulaşılamıyor. Bağlantı ve migration kurulumu
          doğrulanmalıdır.
        </div>
      ) : choices.length ? (
        <ul className="auth-tenants">
          {choices.map((choice) => (
            <li key={choice.branchId}>
              <form action={selectTenantAction}>
                <input
                  type="hidden"
                  name="organizationId"
                  value={choice.organizationId}
                />
                <input type="hidden" name="branchId" value={choice.branchId} />
                <button type="submit">
                  <span>
                    <strong>{choice.organizationName}</strong>
                    <small>{choice.branchName}</small>
                  </span>
                  <ArrowRight size={18} />
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <div className="auth-setup" style={{ display: "grid", gap: "12px" }}>
          <p style={{ margin: 0 }}>
            Hesabınız aktif ancak henüz tanımlı bir işletme ve şube kaydınız
            bulunmuyor. Yeni bir işletme sahibi olarak kaydolduysanız aşağıdan
            kurulumu tamamlayabilirsiniz; mevcut bir işletmeye çalışan olarak
            eklenecekseniz yöneticinizin daveti/atamasını bekleyin.
          </p>
          <form
            action={completeInterruptedOnboardingAction}
            style={{ display: "grid", gap: "10px" }}
          >
            <input
              type="text"
              name="displayName"
              defaultValue={defaultDisplayName}
              placeholder="Ad Soyad"
              required
              maxLength={120}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#0f172a",
              }}
            />
            <input
              type="text"
              name="organizationName"
              defaultValue={defaultOrgName}
              placeholder="İşletme Adı"
              required
              maxLength={120}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#0f172a",
              }}
            />
            <input
              type="text"
              name="branchName"
              defaultValue={defaultBranchName}
              placeholder="İlk Şube Adı (örn. Merkez Şube)"
              required
              maxLength={120}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#0f172a",
              }}
            />
            <Button type="submit">İşletme Kurulumunu Tamamla</Button>
          </form>
        </div>
      )}
      <form action={signOutAction}>
        <Button type="submit" variant="outline">
          Çıkış Yap
        </Button>
      </form>
    </AuthFrame>
  );
}
