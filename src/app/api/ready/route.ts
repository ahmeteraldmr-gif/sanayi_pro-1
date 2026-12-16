import { NextResponse } from "next/server";
import { probeDatabaseReadiness } from "@/server/database";
import { getAppReleaseId } from "@/server/release-info";
import { backendConfigured } from "@/server/security";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Connection: "keep-alive",
};

export async function GET() {
  const release = getAppReleaseId();

  if (!backendConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        ready: true,
        mode: "local",
        checks: { database: "not_configured" },
        release,
        timestamp: Date.now(),
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  try {
    await probeDatabaseReadiness();
    return NextResponse.json(
      {
        ok: true,
        ready: true,
        mode: "database",
        checks: { database: "up" },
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
        checks: { database: "down" },
        release,
        timestamp: Date.now(),
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
