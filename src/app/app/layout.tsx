import "./modules.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ApplicationShell } from "@/components/app-shell/application-shell";
import { DemoProvider } from "@/components/app-shell/demo-provider";
import "./application.css";
import "./records.css";
import "./calendar.css";
import "./fault-finder.css";
import { getVerifiedUser } from "@/server/auth";
import { readLocalSession } from "@/server/local-auth";
import {
  loadTenantWorkspaceSnapshot,
  type ServerWorkspaceSnapshot,
} from "@/server/operations-dal";
import { getTenantContext } from "@/server/tenant";
import { backendConfigured } from "@/server/security";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "SanayiPro | Servis Yönetimi",
  robots: { index: false, follow: false },
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let activeTenantInfo: {
    organizationId?: string;
    branchId?: string;
    organizationName?: string;
    branchName?: string;
    displayName?: string;
    role?: string;
    branchSlug?: string;
    isDemo?: boolean;
    createdAt?: string;
    plan?: string;
    subscriptionStartDate?: string;
    subscriptionEndDate?: string;
    subscriptionPackageName?: string;
    subscriptionSuspended?: boolean;
  } | null = null;
  let initialServerData: ServerWorkspaceSnapshot | null = null;
  const serverBackendReady = backendConfigured();

  // 1. Check for active local session first
  const localSession = await readLocalSession();
  if (localSession) {
    activeTenantInfo = localSession;
  } else if (serverBackendReady) {
    // 2. Fall back to verified Supabase tenant session
    try {
      const tenant = await getTenantContext();
      const verifiedUser = await getVerifiedUser();
      const meta = verifiedUser.user_metadata as
        | Record<string, unknown>
        | undefined;
      const subscriptionEndDate =
        typeof meta?.subscription_end_date === "string" && meta.subscription_end_date.trim()
          ? meta.subscription_end_date.trim()
          : typeof meta?.subscriptionEndDate === "string" && meta.subscriptionEndDate.trim()
            ? meta.subscriptionEndDate.trim()
            : undefined;
      const subscriptionStartDate =
        typeof meta?.subscription_start_date === "string" && meta.subscription_start_date.trim()
          ? meta.subscription_start_date.trim()
          : typeof meta?.subscriptionStartDate === "string" && meta.subscriptionStartDate.trim()
            ? meta.subscriptionStartDate.trim()
            : undefined;
      const subscriptionPackageName =
        typeof meta?.subscription_package === "string" && meta.subscription_package.trim()
          ? meta.subscription_package.trim()
          : typeof meta?.subscriptionPackageName === "string" && meta.subscriptionPackageName.trim()
            ? meta.subscriptionPackageName.trim()
            : undefined;
      const subscriptionSuspended =
        tenant.organizationActive === false ||
        meta?.subscription_suspended === true ||
        meta?.subscriptionSuspended === true;
      activeTenantInfo = {
        organizationId: tenant.organizationId,
        branchId: tenant.branchId,
        organizationName: tenant.organizationName,
        branchName: tenant.branchName,
        displayName:
          tenant.userDisplayName ||
          (typeof meta?.display_name === "string" ? meta.display_name : undefined),
        role: tenant.roleName || "İşletme Sahibi",
        branchSlug: undefined,
        isDemo: false,
        createdAt: verifiedUser.created_at,
        plan: typeof meta?.selected_plan === "string" ? meta.selected_plan : undefined,
        subscriptionStartDate,
        subscriptionEndDate,
        subscriptionPackageName,
        subscriptionSuspended,
      };
      initialServerData = await loadTenantWorkspaceSnapshot();
      const rawSettings =
        meta?.business_settings && typeof meta.business_settings === "object"
          ? Object.fromEntries(
              Object.entries(meta.business_settings as Record<string, unknown>).filter(
                ([, val]) => typeof val === "string",
              ),
            ) as Record<string, string>
          : null;
      if (initialServerData && rawSettings) {
        initialServerData = {
          ...initialServerData,
          operations: {
            ...initialServerData.operations,
            settings: {
              ...initialServerData.operations.settings,
              ...rawSettings,
            },
          },
        };
      }
    } catch {
      redirect("/login?redirect=/sanayipro/app/");
    }
  } else {
    redirect("/login?redirect=/sanayipro/app/");
  }

  return (
    <DemoProvider
      activeTenantInfo={activeTenantInfo}
      initialServerData={initialServerData}
      serverBackendReady={serverBackendReady && !activeTenantInfo?.isDemo}
      localWorkspaceEnabled={Boolean(localSession) && !serverBackendReady}
    >
      <ApplicationShell
        activeTenantInfo={activeTenantInfo}
        localWorkspaceEnabled={Boolean(localSession) && !serverBackendReady}
      >
        {children}
      </ApplicationShell>
    </DemoProvider>
  );
}
