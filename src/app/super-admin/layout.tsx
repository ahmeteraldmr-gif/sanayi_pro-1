import type { Metadata } from "next";
import { type ReactNode } from "react";
import { redirect } from "next/navigation";
import { SuperAdminProvider } from "@/lib/super-admin-provider";
import { SuperAdminShell } from "@/components/super-admin/super-admin-shell";
import { verifyPlatformAdmin } from "@/server/authorization";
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
  const localSession = await readLocalSession();
  if (localSession) {
    if (localSession.role !== "Süper Admin") {
      redirect("/app");
    }
  } else if (backendConfigured()) {
    let userId = "";
    try {
      const supabase = await createAuthClient();
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user || data.user.is_anonymous) {
        redirect("/login?redirect=/sanayipro/super-admin/");
      }
      userId = data.user.id;
    } catch {
      redirect("/login?redirect=/sanayipro/super-admin/");
    }
    try {
      await verifyPlatformAdmin(userId);
    } catch {
      redirect("/app");
    }
  } else {
    redirect("/login?redirect=/sanayipro/super-admin/");
  }

  return (
    <SuperAdminProvider localPersistenceEnabled={Boolean(localSession) && !backendConfigured()}>
      <SuperAdminShell>{children}</SuperAdminShell>
    </SuperAdminProvider>
  );
}
