import { NextResponse } from "next/server";
import { getAppReleaseId } from "@/server/release-info";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { ok: true, release: getAppReleaseId(), timestamp: Date.now() },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Connection": "keep-alive",
      },
    },
  );
}
