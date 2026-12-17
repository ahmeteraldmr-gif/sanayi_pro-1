import { NextResponse } from "next/server";
import { probeDatabaseReadiness } from "@/server/database";
import { getAppReleaseId } from "@/server/release-info";
import { getBackendConfigDiagnostics } from "@/server/security";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Connection: "keep-alive",
};

export async function GET() {
  const release = getAppReleaseId();
  const diag = getBackendConfigDiagnostics();

  if (!diag.backendConfigured) {
    const databaseState =
      diag.runtimeDb === "invalid" ? "invalid" : "not_configured";

    return NextResponse.json(
      {
        ok: false,
        ready: false,
        mode: diag.realBackendRequired ? "unconfigured" : "local",
        backendRequired: diag.realBackendRequired,
        databasePersistence: false,
        checks: {
          auth: diag.auth,
          database: databaseState,
          onboarding: diag.onboardingDb,
        },
        release,
        timestamp: Date.now(),
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const dbCheck = await probeDatabaseReadiness();
    if (!dbCheck.ok) {
      return NextResponse.json(
        {
          ok: false,
          ready: false,
          mode: "database",
          backendRequired: diag.realBackendRequired,
          databasePersistence: false,
          checks: {
            auth: diag.auth,
            database: dbCheck.reason,
            onboarding: diag.onboardingDb,
          },
          release,
          timestamp: Date.now(),
        },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      {
        ok: true,
        ready: true,
        mode: "database",
        backendRequired: diag.realBackendRequired,
        databasePersistence: true,
        checks: {
          auth: diag.auth,
          database: "up",
          onboarding: diag.onboardingDb,
        },
        release,
        timestamp: Date.now(),
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        ready: false,
        mode: "database",
        backendRequired: diag.realBackendRequired,
        databasePersistence: false,
        checks: {
          auth: diag.auth,
          database: "down",
          onboarding: diag.onboardingDb,
        },
        release,
        timestamp: Date.now(),
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
