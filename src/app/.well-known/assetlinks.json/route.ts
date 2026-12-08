import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DEFAULT_TEST_FINGERPRINT =
  "D6:62:77:57:AA:40:00:3C:C5:1A:70:B4:7B:5E:A4:03:F0:EE:D7:1E:86:71:A2:F3:4B:3A:AF:F1:4A:A4:70:F2";

export async function GET() {
  const packageName = process.env.ANDROID_APP_PACKAGE || "com.sanayipro.app";
  const rawFingerprints =
    process.env.ANDROID_SHA256_FINGERPRINT || DEFAULT_TEST_FINGERPRINT;
  const fingerprints = rawFingerprints
    .split(",")
    .map((fp) => fp.trim())
    .filter(Boolean);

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
