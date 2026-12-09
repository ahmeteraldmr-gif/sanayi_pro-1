"use client";

import { useEffect } from "react";

export function SwRegister({ basePath }: { basePath: string }) {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      const swUrl = `${basePath}/sw.js`;
      const scope = `${basePath}/`;
      navigator.serviceWorker
        .register(swUrl, { scope, updateViaCache: "none" })
        .catch(() => {
          // Ignore service worker registration errors in unsupported contexts
        });
    }

    const vv = window.visualViewport;
    if (!vv) return;

    let rafId = 0;
    const syncZoomClass = () => {
      rafId = 0;
      const zoomed = vv.scale > 1.08;
      document.documentElement.classList.toggle("is-pinch-zoomed", zoomed);
    };

    const scheduleSync = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(syncZoomClass);
    };

    syncZoomClass();
    vv.addEventListener("resize", scheduleSync, { passive: true });
    vv.addEventListener("scroll", scheduleSync, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      vv.removeEventListener("resize", scheduleSync);
      vv.removeEventListener("scroll", scheduleSync);
      document.documentElement.classList.remove("is-pinch-zoomed");
    };
  }, [basePath]);

  return null;
}
