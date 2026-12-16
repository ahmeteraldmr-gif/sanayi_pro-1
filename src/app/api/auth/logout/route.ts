import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createAuthClient } from "@/server/supabase";
import { clearLocalSession } from "@/server/local-auth";
import { backendConfigured, TENANT_COOKIE } from "@/server/security";

export const dynamic = "force-dynamic";

function resolveLoginUrl(request: NextRequest): URL {
  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");
  const proto = request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "") || "http";
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || request.nextUrl.host;
  return new URL(`${basePath}/login/`, `${proto}://${host}`);
}

async function performSignOut(request: NextRequest) {
  try {
    if (backendConfigured()) {
      await (await createAuthClient(true)).auth.signOut({ scope: "local" });
    }
  } catch {
    /* Cookies are still cleared locally even if upstream sign-out fails. */
  }

  const store = await cookies();
  store.delete(TENANT_COOKIE);
  await clearLocalSession();
  for (const cookie of store.getAll()) {
    if (/^sb-.+-auth-token(?:\.\d+)?$/.test(cookie.name)) {
      store.delete(cookie.name);
    }
  }

  const response = NextResponse.redirect(resolveLoginUrl(request), 303);
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  return response;
}

export async function POST(request: NextRequest) {
  return performSignOut(request);
}

export async function GET(request: NextRequest) {
  return performSignOut(request);
}
