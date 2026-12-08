import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const packageName = process.env.ANDROID_APP_PACKAGE || "com.sanayipro.app";
  const rawFingerprints = process.env.ANDROID_SHA256_FINGERPRINT || "";
  const fingerprints = rawFingerprints
    .split(",")
    .map((fp) => fp.trim())
    .filter(Boolean);

  if (fingerprints.length === 0) {
    return NextResponse.json([], {
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ],
    {
      headers: { "Cache-Control": "public, max-age=300" },
    },
  );
}
