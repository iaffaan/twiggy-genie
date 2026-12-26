import { healthSchema, type HealthResponse } from "@twiggy/shared";
export async function getHealth(signal: AbortSignal): Promise<HealthResponse> {
  const configured = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  const url = configured
    ? `${configured}/health`
    : process.env.NODE_ENV === "production"
      ? "/health"
      : "http://localhost:4000/health";
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Health check failed");
  return healthSchema.parse(await response.json());
}
