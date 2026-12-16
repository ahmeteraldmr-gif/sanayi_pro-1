import "server-only";
// Development-only fallback used when Supabase is not configured. It is isolated in
// this single module (plus the proxy/layout checks guarded by localAuthEnabled()) so it
// can be deleted without touching the real auth flow. It is refused in production.
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkRateLimit, localAuthEnabled, TENANT_COOKIE } from "./security";

export const LOCAL_SESSION_COOKIE = "sanayipro-session";
const USERS_COOKIE = "sanayipro-registered-users";
const LOCAL_SUPER_ADMIN_EMAIL = "superadmin@sanayipro.com";
const VERIFIED_DEMO_EMAILS = new Set([
  "admin@sanayipro.com",
  "mehmet.usta@sanayipro.com",
  "demo@sanayipro.com",
]);
const FAILURE = { error: "E-posta veya şifre hatalı." };
const LOCAL_HMAC_SECRET =
  process.env.SANAYIPRO_LOCAL_HMAC_SECRET ||
  "sanayipro-dev-hmac-secret-do-not-use-in-prod-v2";

const base = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

type Stored = {
  name: string;
  hash: string;
  org: string;
  branch: string;
  orgId?: string;
  branchId?: string;
  userId?: string;
  role?: string;
  plan?: string;
  createdAt?: string;
  subscriptionEndDate?: string;
};

function signPayload(jsonPayload: string): string {
  const encoded = Buffer.from(jsonPayload, "utf8").toString("base64url");
  const sig = createHmac("sha256", LOCAL_HMAC_SECRET)
    .update(encoded)
    .digest("hex");
  return `${encoded}.${sig}`;
}

export function verifySignedCookiePayload<T>(raw: string | undefined): T | null {
  if (!localAuthEnabled()) return null;
  if (!raw) return null;
  const dotIdx = raw.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = raw.slice(0, dotIdx);
  const signature = raw.slice(dotIdx + 1);
  if (!encoded || !signature || signature.length !== 64) return null;
  try {
    const expected = Buffer.from(
      createHmac("sha256", LOCAL_HMAC_SECRET).update(encoded).digest("hex"),
      "hex",
    );
    const actual = Buffer.from(signature, "hex");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return null;
    }
    const decoded = Buffer.from(encoded, "base64url").toString("utf8");
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

// Passwords are never stored: only a salted scrypt hash lives in the httpOnly cookie.
function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, Buffer.from(salt, "hex"), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function verifyConfiguredSuperAdminPassword(candidate: string): boolean {
  const configured = process.env.SANAYIPRO_LOCAL_SUPERADMIN_PASSWORD;
  if (!configured || configured.length < 8) return false;
  const expectedDigest = createHash("sha256").update(configured, "utf8").digest();
  const actualDigest = createHash("sha256").update(candidate, "utf8").digest();
  return timingSafeEqual(expectedDigest, actualDigest);
}

function isVerifiedDemoEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    VERIFIED_DEMO_EMAILS.has(normalized) ||
    (normalized.startsWith("demo.") && normalized.endsWith("@sanayipro.com"))
  );
}
async function readUsers() {
  const raw = (await cookies()).get(USERS_COOKIE)?.value;
  const parsed = verifySignedCookiePayload<Record<string, Stored>>(raw);
  return parsed && typeof parsed === "object" ? parsed : {};
}
async function startSession(session: {
  email: string;
  displayName: string;
  organizationName: string;
  branchName: string;
  role: string;
  organizationId: string;
  branchId: string;
  userId: string;
  isDemoSession?: boolean;
  branchSlug?: string;
  plan?: string;
  createdAt?: string;
  subscriptionEndDate?: string;
}) {
  const store = await cookies();
  const options = { ...base, maxAge: 60 * 60 * 24 * 7 };
  store.set(
    TENANT_COOKIE,
    JSON.stringify({
      organizationId: session.organizationId,
      branchId: session.branchId,
    }),
    options,
  );
  store.set(
    LOCAL_SESSION_COOKIE,
    signPayload(
      JSON.stringify({
        ...session,
        createdAt: session.createdAt || new Date().toISOString(),
      }),
    ),
    options,
  );
}
const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

export async function localSignIn(email: string, password: string, redirectTo?: string) {
  if (!localAuthEnabled()) return FAILURE;
  try {
    checkRateLimit(`local-signin:${email}`, 12, 60_000);
  } catch {
    return { error: "Çok fazla hatalı giriş denemesi yapıldı. Lütfen 1 dakika bekleyin." };
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (isVerifiedDemoEmail(normalizedEmail)) {
    return FAILURE;
  }

  const users = await readUsers();
  const registered = users[normalizedEmail];
  if (registered && verifyPassword(password, registered.hash)) {
    const isSuperAdmin = registered.role === "Süper Admin";
    await startSession({
      email: normalizedEmail,
      displayName: registered.name,
      organizationName: registered.org,
      branchName: registered.branch,
      role: registered.role ?? "İşletme Sahibi",
      organizationId: registered.orgId ?? uuid(1),
      branchId: registered.branchId ?? uuid(11),
      userId: registered.userId ?? uuid(101),
      isDemoSession: false,
      plan: registered.plan,
      createdAt: registered.createdAt,
      subscriptionEndDate: registered.subscriptionEndDate,
    });
    if (isSuperAdmin) {
      const target =
        redirectTo && (redirectTo === "/super-admin" || redirectTo.startsWith("/super-admin/"))
          ? redirectTo
          : "/super-admin";
      redirect(target);
    }
    const target =
      redirectTo &&
      redirectTo.startsWith("/") &&
      redirectTo !== "/super-admin" &&
      !redirectTo.startsWith("/super-admin/")
        ? redirectTo
        : "/app";
    redirect(target);
  }

  if (
    normalizedEmail === LOCAL_SUPER_ADMIN_EMAIL &&
    verifyConfiguredSuperAdminPassword(password)
  ) {
    await startSession({
      email: LOCAL_SUPER_ADMIN_EMAIL,
      displayName: "Platform Yöneticisi",
      organizationName: "SanayiPro Platform",
      branchName: "Platform Merkezi",
      role: "Süper Admin",
      organizationId: uuid(0),
      branchId: uuid(0),
      userId: uuid(0),
      isDemoSession: false,
    });
    const target =
      redirectTo && (redirectTo === "/super-admin" || redirectTo.startsWith("/super-admin/"))
        ? redirectTo
        : "/super-admin";
    redirect(target);
  }

  return FAILURE;
}

export async function localSignUp(input: {
  fullName: string;
  email: string;
  password: string;
  organizationName: string;
  branchName: string;
  plan?: string;
}) {
  if (!localAuthEnabled())
    return { error: "Kayıt şu anda tamamlanamıyor. Lütfen daha sonra tekrar deneyin." };
  try {
    checkRateLimit(`local-signup:${input.email}`, 8, 60_000);
  } catch {
    return { error: "Çok fazla kayıt denemesi yapıldı. Lütfen kısa süre sonra tekrar deneyin." };
  }
  const users = await readUsers();
  if (users[input.email] || input.email === LOCAL_SUPER_ADMIN_EMAIL || isVerifiedDemoEmail(input.email))
    return { error: "Bu e-posta adresi ile kayıtlı bir hesap zaten var." };
  const random = () => Math.floor(100000000000 + Math.random() * 900000000000);
  const orgId = uuid(random());
  const branchId = uuid(random());
  const userId = uuid(random());
  const createdAt = new Date().toISOString();
  users[input.email] = {
    name: input.fullName,
    hash: hashPassword(input.password),
    org: input.organizationName,
    branch: input.branchName,
    orgId,
    branchId,
    userId,
    role: "İşletme Sahibi",
    plan: input.plan,
    createdAt,
  };
  const signed = signPayload(JSON.stringify(users));
  if (Buffer.byteLength(signed, "utf8") > 3800) {
    return {
      error:
        "Yerel demo tarayıcı hesap kotası doldu. Lütfen tarayıcı çerezlerini temizleyin veya gerçek veritabanı bağlantısı kurun.",
    };
  }
  (await cookies()).set(USERS_COOKIE, signed, {
    ...base,
    maxAge: 60 * 60 * 24 * 30,
  });
  await startSession({
    email: input.email,
    displayName: input.fullName,
    organizationName: input.organizationName,
    branchName: input.branchName,
    role: "İşletme Sahibi",
    organizationId: orgId,
    branchId,
    userId,
    isDemoSession: false,
    plan: input.plan,
    createdAt,
  });
  redirect("/app");
}

const PLAN_FROM_PACKAGE_ID: Record<string, string> = {
  "pkg-starter": "baslangic",
  "pkg-atolye": "atolye",
  "pkg-pro": "profesyonel",
};

export async function localCreateBusinessAccount(input: {
  organizationName: string;
  ownerName: string;
  branchName?: string;
  email: string;
  tempPassword: string;
  packageId?: string;
  startDate?: string;
  days?: number;
}): Promise<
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
  | { ok: false; error: string }
> {
  if (!localAuthEnabled()) {
    return {
      ok: false,
      error: "Yerel demo hesap oluşturma bu ortamda devre dışı.",
    };
  }

  const caller = await readLocalSession();
  if (!caller || caller.role !== "Süper Admin") {
    return {
      ok: false,
      error: "Bu işlem için yetkili Süper Admin oturumu gereklidir.",
    };
  }

  const orgName = input.organizationName.trim();
  const ownerName = input.ownerName.trim();
  const branchName = (input.branchName || "").trim() || "Merkez Şube";
  const email = input.email.trim().toLowerCase();
  const tempPassword = input.tempPassword;

  if (orgName.length < 2 || ownerName.length < 2) {
    return {
      ok: false,
      error: "İşletme adı ve yetkili ad soyadı en az 2 karakter olmalıdır.",
    };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      error: "Geçerli bir yönetici giriş e-postası girin.",
    };
  }
  if (!tempPassword || tempPassword.length < 8) {
    return {
      ok: false,
      error: "Geçici şifre en az 8 karakter olmalıdır.",
    };
  }

  try {
    checkRateLimit(`local-sa-create:${email}`, 12, 60_000);
  } catch {
    return {
      ok: false,
      error: "Çok fazla işletme açma denemesi yapıldı. Lütfen 1 dakika bekleyin.",
    };
  }

  const users = await readUsers();
  if (users[email] || email === LOCAL_SUPER_ADMIN_EMAIL || isVerifiedDemoEmail(email)) {
    return {
      ok: false,
      error: "Bu giriş e-postası ile kayıtlı bir hesap zaten var.",
    };
  }

  const days = Math.min(3650, Math.max(1, Math.round(Number(input.days) || 365)));
  const parsedStart = input.startDate ? new Date(input.startDate) : new Date();
  const startObj = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart;
  const startDate = startObj.toISOString().slice(0, 10);
  const endObj = new Date(startObj.getTime() + days * 86_400_000);
  const endDate = endObj.toISOString().slice(0, 10);

  const organizationId = randomUUID();
  const branchId = randomUUID();
  const userId = randomUUID();
  const plan = PLAN_FROM_PACKAGE_ID[input.packageId ?? ""] ?? "profesyonel";

  users[email] = {
    name: ownerName,
    hash: hashPassword(tempPassword),
    org: orgName,
    branch: branchName,
    orgId: organizationId,
    branchId,
    userId,
    role: "İşletme Sahibi",
    plan,
    createdAt: startObj.toISOString(),
    subscriptionEndDate: endDate,
  };

  const signed = signPayload(JSON.stringify(users));
  if (Buffer.byteLength(signed, "utf8") > 3800) {
    return {
      ok: false,
      error: "Yerel demo tarayıcı hesap kotası doldu. Lütfen mevcut test çerezlerini temizleyin.",
    };
  }

  (await cookies()).set(USERS_COOKIE, signed, {
    ...base,
    maxAge: 60 * 60 * 24 * 30,
  });

  return {
    ok: true,
    data: {
      organizationId,
      branchId,
      userId,
      loginEmail: email,
      branchName,
      startDate,
      endDate,
    },
  };
}

export async function clearLocalSession() {
  (await cookies()).delete(LOCAL_SESSION_COOKIE);
}

export async function startSuperAdminSession() {
  if (!localAuthEnabled()) return;
  await startSession({
    email: LOCAL_SUPER_ADMIN_EMAIL,
    displayName: "Platform Yöneticisi",
    organizationName: "SanayiPro Platform",
    branchName: "Platform Merkezi",
    role: "Süper Admin",
    organizationId: uuid(0),
    branchId: uuid(0),
    userId: uuid(0),
    isDemoSession: false,
  });
}

export async function readLocalSession() {
  if (!localAuthEnabled()) return null;
  const raw = (await cookies()).get(LOCAL_SESSION_COOKIE)?.value;
  const parsed = verifySignedCookiePayload<Record<string, unknown>>(raw);
  if (!parsed) return null;
  try {
    const email = String(parsed.email || "");
    if (Boolean(parsed.isDemoSession) || isVerifiedDemoEmail(email)) {
      return null;
    }
    return {
      organizationId: String(parsed.organizationId || ""),
      branchId: String(parsed.branchId || ""),
      organizationName: String(parsed.organizationName || ""),
      branchName: String(parsed.branchName || ""),
      displayName: String(parsed.displayName || ""),
      role: String(parsed.role || "İşletme Sahibi"),
      branchSlug: undefined,
      isDemo: false,
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : undefined,
      plan: typeof parsed.plan === "string" ? parsed.plan : undefined,
      subscriptionEndDate:
        typeof parsed.subscriptionEndDate === "string"
          ? parsed.subscriptionEndDate
          : undefined,
    };
  } catch {
    return null;
  }
}
