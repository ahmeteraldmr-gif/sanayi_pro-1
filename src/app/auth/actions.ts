"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createAuthClient } from "@/server/supabase";
import { getVerifiedUser } from "@/server/auth";
import { authorizeVerifiedIdentity } from "@/server/authorization";
import {
  clearLocalSession,
  localSignIn,
  localSignUp,
  startSuperAdminSession,
} from "@/server/local-auth";
import { provisionOwnerAccount } from "@/server/onboarding";
import { completeSignIn } from "@/server/post-auth";
import {
  AccessError,
  backendConfigured,
  isUuid,
  localAuthEnabled,
  onboardingConfigured,
  sanitizeRedirectUrl,
  TENANT_COOKIE,
} from "@/server/security";

function describeServerError(error: unknown) {
  const err = error as {
    code?: unknown;
    status?: unknown;
    meta?: { code?: unknown };
    cause?: { code?: unknown; message?: unknown };
    message?: unknown;
  } | null;
  return {
    code:
      typeof err?.code === "string"
        ? err.code
        : typeof err?.meta?.code === "string"
          ? err.meta.code
          : typeof err?.cause?.code === "string"
            ? err.cause.code
            : undefined,
    status: typeof err?.status === "number" ? err.status : undefined,
    message:
      error instanceof Error
        ? error.message.slice(0, 180)
        : typeof err?.message === "string"
          ? err.message.slice(0, 180)
          : "unknown_error",
  };
}

function isDatabaseSchemaOrConnectionError(error: unknown): boolean {
  if (
    error instanceof AccessError &&
    (error.code === "UNAVAILABLE" || error.code === "CONFIGURATION")
  ) {
    return true;
  }
  const info = describeServerError(error);
  const code = info.code ?? "";
  if (
    code === "P2021" ||
    code === "P2010" ||
    code === "P1001" ||
    code === "42P01" ||
    code === "42501" ||
    code === "42883" ||
    code.startsWith("08")
  ) {
    return true;
  }
  return /does not exist|permission denied for schema|ECONNREFUSED|certificate verify failed/i.test(
    info.message,
  );
}

export type LoginState = { error?: string } | null;

export type SignUpState = {
  error?: string;
  emailConfirmationRequired?: boolean;
  message?: string;
} | null;

const LOGIN_ERROR = "E-posta veya şifre hatalı.";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isRedirect(error: unknown) {
  return (
    !!error &&
    typeof error === "object" &&
    "digest" in error &&
    String((error as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
  );
}

/**
 * Progressive-enhancement HTML form POSTs (without JS / `next-action` header)
 * omit `basePath` on 303 redirects in Next.js 16; ensure `basePath` is preserved
 * only for non-JS native form redirects while keeping RSC action navigation intact.
 */
async function actionRedirect(target: string): Promise<never> {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  if (
    basePath &&
    target.startsWith("/") &&
    target !== basePath &&
    !target.startsWith(`${basePath}/`)
  ) {
    const reqHeaders = await headers();
    const isRscAction =
      reqHeaders.has("next-action") ||
      Boolean(reqHeaders.get("accept")?.includes("text/x-component"));
    if (!isRscAction) {
      redirect(`${basePath}${target}`);
    }
  }
  redirect(target);
}

export async function signInAction(
  previous: LoginState,
  form: FormData,
): Promise<LoginState> {
  void previous;
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const rawRedirect = String(form.get("redirectTo") ?? "").trim();
  const redirectTo = rawRedirect ? sanitizeRedirectUrl(rawRedirect, "") : "";

  if (
    email.length > 254 ||
    !emailPattern.test(email) ||
    !password ||
    password.length > 1024
  ) {
    return { error: LOGIN_ERROR };
  }

  // When a real backend is not configured, use local preview auth ONLY if explicitly allowed
  if (!backendConfigured()) {
    if (!localAuthEnabled()) {
      return {
        error:
          "Sunucu kimlik doğrulama ve veritabanı bağlantısı yapılandırılmamış. Giriş yapılamıyor.",
      };
    }
    return localSignIn(email, password, redirectTo);
  }

  let target = "/auth/tenant";
  try {
    const client = await createAuthClient(true);
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.user || data.user.is_anonymous) {
      return { error: LOGIN_ERROR };
    }
    target = await completeSignIn(data.user);
    if (redirectTo && redirectTo.startsWith("/")) {
      target = redirectTo;
    }
  } catch (err) {
    if (isRedirect(err)) throw err;
    console.error("[sanayipro/auth] signInAction workspace failure", describeServerError(err));
    if (isDatabaseSchemaOrConnectionError(err)) {
      return {
        error:
          "Giriş doğrulandı ancak veritabanı tabloları hazır değil veya bağlantıya ulaşılamıyor. Lütfen kurulum/migration durumunu doğrulayıp tekrar deneyin.",
      };
    }
    return {
      error: "Giriş şu anda tamamlanamıyor. Lütfen daha sonra tekrar deneyin.",
    };
  }
  return await actionRedirect(target);
}

export async function signInFormAction(form: FormData): Promise<void> {
  await signInAction(null, form);
}

export async function startSuperAdminAction(targetOrForm?: string | FormData): Promise<void> {
  if (!localAuthEnabled()) {
    await actionRedirect("/login/?error=demo_disabled");
  }
  const redirectTo = typeof targetOrForm === "string" ? targetOrForm : String(targetOrForm?.get?.("redirectTo") ?? "");
  await startSuperAdminSession();
  const safe = sanitizeRedirectUrl(redirectTo, "/super-admin");
  const target = safe === "/super-admin" || safe.startsWith("/super-admin/") ? safe : "/super-admin";
  await actionRedirect(target);
}

async function requestOrigin() {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host");
  if (!host) return undefined;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const protocol = local ? "http" : "https";
  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return undefined;
  }
}

export async function signUpAction(
  previous: SignUpState,
  form: FormData,
): Promise<SignUpState> {
  void previous;

  const fullName = String(form.get("fullName") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const passwordConfirm = String(form.get("passwordConfirm") ?? "");
  const organizationName = String(form.get("organizationName") ?? "").trim();
  const branchName = String(form.get("branchName") ?? "").trim();
  const rawPlan = String(form.get("selectedPlan") ?? "").trim().toLowerCase();
  const selectedPlan =
    rawPlan === "baslangic" || rawPlan === "atolye" || rawPlan === "profesyonel"
      ? rawPlan
      : undefined;

  if (!fullName) {
    return { error: "Lütfen ad ve soyadınızı girin." };
  }
  if (!email || !emailPattern.test(email) || email.length > 254) {
    return { error: "Geçerli bir e-posta adresi girin." };
  }
  if (!password || password.length < 8 || password.length > 1024) {
    return { error: "Şifre en az 8 karakter olmalıdır." };
  }
  if (password !== passwordConfirm) {
    return { error: "Girdiğiniz şifreler eşleşmiyor." };
  }
  if (!organizationName) {
    return { error: "Lütfen işletme adını girin." };
  }
  if (!branchName) {
    return { error: "Lütfen ilk şube adını girin." };
  }
  if (fullName.length > 120 || organizationName.length > 120 || branchName.length > 120) {
    return { error: "Girilen bilgiler çok uzun. Lütfen kısaltın." };
  }

  if (!backendConfigured()) {
    if (!localAuthEnabled()) {
      return {
        error:
          "Sunucu veritabanı ve kimlik doğrulama yapılandırılmamış. Üretim ortamında tarayıcıya yerel kayıt açılmaz.",
      };
    }
    return localSignUp({
      fullName,
      email,
      password,
      organizationName,
      branchName,
      plan: selectedPlan,
    });
  }

  // Never create an Auth user we are unable to provision a workspace for.
  if (!onboardingConfigured()) {
    return {
      error: "Kayıt şu anda tamamlanamıyor. Lütfen daha sonra tekrar deneyin.",
    };
  }

  let target: string | null = null;
  try {
    const client = await createAuthClient(true);
    const origin = await requestOrigin();
    const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: fullName,
          organization_name: organizationName,
          branch_name: branchName,
          ...(selectedPlan ? { selected_plan: selectedPlan } : {}),
        },
        emailRedirectTo: origin ? `${origin}${basePath}/auth/callback/` : undefined,
      },
    });

    if (error) {
      if (
        error.status === 422 ||
        error.message?.toLowerCase().includes("already registered")
      ) {
        return { error: "Bu e-posta adresi ile kayıtlı bir hesap zaten var." };
      }
      return {
        error:
          "Kayıt işlemi şu anda tamamlanamıyor. Lütfen bilgilerinizi kontrol edin.",
      };
    }
    if (!data.user || data.user.is_anonymous) {
      return { error: "Hesap oluşturulamadı. Lütfen tekrar deneyin." };
    }
    // Supabase hides duplicate e-mails behind an identity-less user object.
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { error: "Bu e-posta adresi ile kayıtlı bir hesap zaten var." };
    }

    // One RLS-bound transaction: profile, organization, branch, owner role and both
    // memberships — or nothing. data.user.id comes from the Auth server response.
    try {
      await provisionOwnerAccount({
        userId: data.user.id,
        displayName: fullName,
        organizationName,
        branchName,
      });
    } catch (provErr) {
      console.error(
        "[sanayipro/auth] signUpAction provisioning failed",
        describeServerError(provErr),
      );
      return {
        error:
          "Hesabınız oluşturuldu ancak işletme kurulumu tamamlanamadı. Kurulum hazır olduğunda aynı hesapla giriş yaparak işletme kurulumunu tamamlayabilirsiniz.",
      };
    }

    if (!data.session) {
      return {
        emailConfirmationRequired: true,
        message:
          "E-posta adresinize doğrulama bağlantısı gönderdik. Lütfen gelen kutunuzu kontrol edin.",
      };
    }
    target = await completeSignIn(data.user);
  } catch (err) {
    if (isRedirect(err)) throw err;
    return { error: "Kayıt sırasında bir hata oluştu. Lütfen tekrar deneyin." };
  }
  return await actionRedirect(target);
}

export async function selectTenantAction(form: FormData) {
  const organizationId = form.get("organizationId");
  const branchId = form.get("branchId");
  if (!isUuid(organizationId) || !isUuid(branchId)) {
    return await actionRedirect("/auth/tenant?denied=1");
  }
  try {
    const user = await getVerifiedUser();
    await authorizeVerifiedIdentity(
      user.id,
      { organizationId, branchId },
      "app.access",
      async (tx) => {
        void tx;
      },
    );
    (await cookies()).set(
      TENANT_COOKIE,
      JSON.stringify({ organizationId, branchId }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 8,
      },
    );
  } catch {
    await actionRedirect("/auth/tenant?denied=1");
  }
  await actionRedirect("/app");
}

export async function completeInterruptedOnboardingAction(form: FormData) {
  if (!backendConfigured() || !onboardingConfigured()) {
    return await actionRedirect("/auth/tenant?setupError=config");
  }
  let user;
  try {
    user = await getVerifiedUser();
  } catch {
    return await actionRedirect("/login");
  }
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const displayName = String(
    form.get("displayName") ?? meta.display_name ?? "",
  ).trim();
  const organizationName = String(
    form.get("organizationName") ?? meta.organization_name ?? "",
  ).trim();
  const branchName = String(
    form.get("branchName") ?? meta.branch_name ?? "",
  ).trim();
  if (!displayName || !organizationName || !branchName) {
    return await actionRedirect("/auth/tenant?setupError=missing");
  }
  try {
    await provisionOwnerAccount({
      userId: user.id,
      displayName,
      organizationName,
      branchName,
    });
    const target = await completeSignIn(user);
    return await actionRedirect(target);
  } catch (err) {
    if (isRedirect(err)) throw err;
    console.error(
      "[sanayipro/auth] completeInterruptedOnboardingAction failed",
      describeServerError(err),
    );
    return await actionRedirect("/auth/tenant?setupError=unavailable");
  }
}

export async function signOutAction() {
  try {
    if (backendConfigured()) {
      await (await createAuthClient(true)).auth.signOut({ scope: "local" });
    }
  } catch {
    /* Local cookies are cleared even if the provider is unavailable. */
  }
  const store = await cookies();
  store.delete(TENANT_COOKIE);
  await clearLocalSession();
  for (const cookie of store.getAll()) {
    if (/^sb-.+-auth-token(?:\.\d+)?$/.test(cookie.name)) {
      store.delete(cookie.name);
    }
  }
  await actionRedirect("/login/");
}

export type PasswordResetState = {
  ok: boolean;
  message?: string;
  error?: string;
};

export async function requestPasswordResetAction(
  emailInput: string,
): Promise<PasswordResetState> {
  const email = emailInput.trim().toLowerCase();
  if (!email || !emailPattern.test(email) || email.length > 254) {
    return {
      ok: false,
      error: "Lütfen kayıtlı e-posta adresinizi doğru biçimde girin.",
    };
  }

  if (!backendConfigured()) {
    return {
      ok: false,
      error:
        "Bu kurulumda sunucu e-posta servisi yapılandırılmadığı için şifre sıfırlama bağlantısı gönderilemiyor.",
    };
  }

  try {
    const client = await createAuthClient(true);
    const origin = await requestOrigin();
    const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: origin ? `${origin}${basePath}/auth/callback/?next=/login/` : undefined,
    });
    if (error) {
      return {
        ok: false,
        error:
          "Şifre sıfırlama isteği şu anda iletilemedi. Lütfen daha sonra tekrar deneyin.",
      };
    }
    return {
      ok: true,
      message:
        "Eğer bu e-posta adresine kayıtlı bir hesabınız varsa, şifre sıfırlama bağlantısı gönderildi. Lütfen gelen kutunuzu kontrol edin.",
    };
  } catch {
    return {
      ok: false,
      error:
        "Şifre sıfırlama isteği gönderilirken bağlantı hatası oluştu. Lütfen tekrar deneyin.",
    };
  }
}
