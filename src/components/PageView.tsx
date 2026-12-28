"use client";

/**
 * PageView — كيصيفط زيارة وحدة لـ/api/track فـ كل تنقّل.
 * ما كيصيفطش: /stats · و كيصيفط مرة وحدة فـ كل جلسة لنفس الصفحة.
 */
import { useEffect } from "react";
import { usePathname } from "next/navigation";

function isAppShell(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const mm = window.matchMedia?.bind(window);
    if (mm?.("(display-mode: standalone)").matches) return true;
    if (mm?.("(display-mode: minimal-ui)").matches) return true;
    if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
    if (/\bwv\b|; wv\)/i.test(navigator.userAgent)) return true;
    if (/NovaAIApp/i.test(navigator.userAgent)) return true;
  } catch {
    /* ignore */
  }
  return false;
}

export function PageView() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/stats") || pathname.startsWith("/api/")) return;

    const key = `nova-pv:${pathname}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* sessionStorage محجوب — كنكملو عادي */
    }

    const payload = JSON.stringify({ path: pathname, source: isAppShell() ? "app" : "web" });

    try {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        const blob = new Blob([payload], { type: "application/json" });
        if (navigator.sendBeacon("/api/track", blob)) return;
      }
    } catch {
      /* fallback لـfetch */
    }

    fetch("/api/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive: true,
      credentials: "omit",
    }).catch(() => undefined);
  }, [pathname]);

  return null;
}
