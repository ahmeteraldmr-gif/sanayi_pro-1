import type { Metadata } from "next";
import { type ReactNode } from "react";
import { redirect, unstable_rethrow } from "next/navigation";
import { SuperAdminProvider } from "@/lib/super-admin-provider";
import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import {
  listPlatformOrganizations,
  verifyPlatformAdmin,
} from "@/server/authorization";
import { type PlatformBusiness } from "@/lib/super-admin-data";
import { readLocalSession } from "@/server/local-auth";
import { backendConfigured } from "@/server/security";
import { createAuthClient } from "@/server/supabase";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "SanayiPro Süper Admin | Platform & Müşteri Yönetimi",
  description: "SanayiPro oto servis SaaS platformu süper admin yönetim merkezi.",
  robots: { index: false, follow: false },
};

export default async function SuperAdminLayout({ children }: { children: ReactNode }) {
  const backendReady = backendConfigured();
  const localSession = await readLocalSession();
  let initialBusinesses: PlatformBusiness[] = [];

  if (localSession) {
    if (localSession.role !== "Süper Admin") {
      redirect("/app");
    }
  } else if (backendReady) {
    let userId = "";
    try {
      const supabase = await createAuthClient();
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user || data.user.is_anonymous) {
        redirect("/login?redirect=/sanayipro/super-admin/");
      }
      userId = data.user.id;
    } catch (err) {
      unstable_rethrow(err);
      redirect("/login?redirect=/sanayipro/super-admin/");
    }
    try {
      await verifyPlatformAdmin(userId);
    } catch (err) {
      unstable_rethrow(err);
      console.error(
        "[SuperAdminLayout] Platform admin verification failed:",
        err instanceof Error ? err.message : String(err),
      );
      redirect("/app");
    }
    try {
      initialBusinesses = await listPlatformOrganizations(userId);
    } catch (err) {
      console.error(
        "[SuperAdminLayout] Failed to list organizations:",
        err instanceof Error ? err.message : String(err),
      );
      initialBusinesses = [];
    }
  } else {
    redirect("/login?redirect=/sanayipro/super-admin/");
  }

  return (
    <SuperAdminProvider
      initialBusinesses={initialBusinesses}
      serverBackendReady={backendReady}
      localPersistenceEnabled={Boolean(localSession) && !backendReady}
    >
      <SuperAdminShell>{children}</SuperAdminShell>
    </SuperAdminProvider>
  );
}
