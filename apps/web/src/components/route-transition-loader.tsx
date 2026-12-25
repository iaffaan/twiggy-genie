"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { EditorialLoader } from "./chat/editorial-loader";

const TRACKED_PREFIXES = ["/", "/chat", "/profile", "/approve", "/login", "/signup"];
const FALLBACK_TIMEOUT_MS = 6000;

function isTrackedInternalPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return TRACKED_PREFIXES.some(
    (prefix) => prefix !== "/" && (pathname === prefix || pathname.startsWith(`${prefix}/`)),
  );
}

export function RouteTransitionLoader() {
  const pathname = usePathname();
  const [fromPath, setFromPath] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visible = fromPath !== null && fromPath === pathname;

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a");
      if (!anchor) return;
      if (anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === pathname) return;
      if (!isTrackedInternalPath(url.pathname)) return;

      setFromPath(pathname);
      clearTimer();
      timerRef.current = setTimeout(() => {
        setFromPath(null);
      }, FALLBACK_TIMEOUT_MS);
    };

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimer();
    };
  }, [pathname]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-center"
    >
      <div className="h-1 w-full overflow-hidden bg-[#EED8FF]">
        <div className="genie-route-bar h-full w-1/3 bg-[#1652F0]" />
      </div>
      <div className="mt-3">
        <EditorialLoader label="Opening page…" />
      </div>
    </div>
  );
}
