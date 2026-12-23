"use client";
import { useEffect, useState } from "react";
import { getHealth } from "../lib/health";
import type { HealthResponse } from "@twiggy/shared";

export function HealthStatus() {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<HealthResponse | "loading" | "failed">("loading");
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let active = true;
    getHealth(controller.signal)
      .then(
        (data) => {
          if (active) setResult(data);
        },
        () => {
          if (active) setResult("failed");
        },
      )
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);
  return (
    <div className="mt-9 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm shadow-sm">
      <span role="status" className="flex items-center gap-2 font-semibold">
        <span
          className={`size-2.5 rounded-full ${result === "loading" ? "motion-safe:animate-pulse bg-amber-500" : result === "failed" ? "bg-red-600" : "bg-emerald-600"}`}
        />
        {result === "loading"
          ? "Checking backend…"
          : result === "failed"
            ? "Backend unavailable"
            : "Backend connected"}
      </span>
      {typeof result === "object" && (
        <span className="font-mono text-xs text-stone-600">v{result.version}</span>
      )}
      {result !== "loading" && (
        <button
          className="cursor-pointer border-l border-stone-200 pl-3 font-semibold text-orange-800 hover:underline"
          onClick={() => {
            setResult("loading");
            retry(attempt + 1);
          }}
        >
          {result === "failed" ? "Retry" : "Check again"}
        </button>
      )}
    </div>
  );
}
