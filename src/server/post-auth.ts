import "server-only";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import {
  tenantChoicesForVerifiedIdentity,
  verifyPlatformAdmin,
} from "./authorization";
import { ensureOwnerProvisioned } from "./onboarding";
import { TENANT_COOKIE, onboardingConfigured } from "./security";

// Runs after Supabase has verified the identity (sign-in, sign-up with session or
// e-mail confirmation callback). Completes any interrupted onboarding, then selects the
// tenant on the server from real memberships; the cookie only carries IDs.
export async function completeSignIn(user: User): Promise<string> {
  const store = await cookies();
  let choices = await tenantChoicesForVerifiedIdentity(user.id);
  if (!choices.length) {
    try {
      await verifyPlatformAdmin(user.id);
      store.delete(TENANT_COOKIE);
      return "/super-admin";
    } catch {
      // Not a platform admin; continue with normal tenant onboarding/selection.
    }
  }
  if (!choices.length && onboardingConfigured()) {
    try {
      await ensureOwnerProvisioned(user);
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code)
          : undefined;
      console.error("[sanayipro/post-auth] ensureOwnerProvisioned failed", {
        code,
        message: error instanceof Error ? error.message.slice(0, 160) : "unknown",
      });
    }
    choices = await tenantChoicesForVerifiedIdentity(user.id);
  }
  if (choices.length === 1) {
    store.set(
      TENANT_COOKIE,
      JSON.stringify({
        organizationId: choices[0].organizationId,
        branchId: choices[0].branchId,
      }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 8,
      },
    );
    return "/app";
  }
  store.delete(TENANT_COOKIE);
  return "/auth/tenant";
}
