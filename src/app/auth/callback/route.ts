import { NextResponse, type NextRequest } from "next/server";
import { createAuthClient } from "@/server/supabase";
import { completeSignIn } from "@/server/post-auth";
import { backendConfigured, sanitizeRedirectUrl } from "@/server/security";

export const dynamic = "force-dynamic";

function resolveSubpathUrl(request: NextRequest, targetPath: string): URL {
  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");
  const clean = targetPath.startsWith("/") ? targetPath : `/${targetPath}`;
  const withBase =
    basePath && !clean.startsWith(`${basePath}/`) && clean !== basePath
      ? `${basePath}${clean}`
      : clean;
  const proto =
    request.headers.get("x-forwarded-proto") ||
    request.nextUrl.protocol.replace(":", "") ||
    "http";
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl.host;
  return new URL(withBase, `${proto}://${host}`);
}

// E-mail confirmation link target (PKCE). Exchanges the one-time code for a session
// stored in httpOnly cookies, completes onboarding if needed and enters the app.
export async function GET(request: NextRequest) {
  const login = (suffix = "") => resolveSubpathUrl(request, `/login/${suffix}`);
  const code = request.nextUrl.searchParams.get("code");
  const nextParam = sanitizeRedirectUrl(
    request.nextUrl.searchParams.get("next") ?? "",
    "",
  );
  if (!backendConfigured() || !code || code.length > 2048)
    return NextResponse.redirect(login());
  try {
    const client = await createAuthClient(true);
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error || !data.user || data.user.is_anonymous)
      return NextResponse.redirect(login());
    const target = await completeSignIn(data.user);
    const destination =
      nextParam && (nextParam.startsWith("/app") || nextParam.startsWith("/auth/") || nextParam.startsWith("/login"))
        ? nextParam
        : target;
    return NextResponse.redirect(resolveSubpathUrl(request, destination));
  } catch {
    return NextResponse.redirect(login());
  }
}
