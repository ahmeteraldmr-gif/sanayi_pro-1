"use client";

import { useEffect } from "react";

export function SwRegister({ basePath }: { basePath: string }) {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const swUrl = `${basePath}/sw.js`;
    const scope = `${basePath}/`;
    navigator.serviceWorker
      .register(swUrl, { scope, updateViaCache: "none" })
      .catch(() => {
        // Ignore service worker registration errors in unsupported contexts
      });
  }, [basePath]);

  return null;
}
