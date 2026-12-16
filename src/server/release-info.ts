import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";

let cachedRelease: string | null = null;
const PACKAGE_VERSION = "0.1.0";

export function getAppReleaseId(): string {
  const fromEnv =
    process.env.SANAYIPRO_RELEASE?.trim() ||
    process.env.GIT_SHA?.trim() ||
    process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (fromEnv) return fromEnv.slice(0, 32);

  if (cachedRelease) return cachedRelease;

  try {
    const buildId = readFileSync(
      path.join(process.cwd(), ".next", "BUILD_ID"),
      "utf8",
    ).trim();
    if (buildId) {
      cachedRelease = buildId;
      return cachedRelease;
    }
  } catch {
    // Fallback when running outside a built .next directory (dev/unit tests).
  }

  return `v${PACKAGE_VERSION}`;
}
