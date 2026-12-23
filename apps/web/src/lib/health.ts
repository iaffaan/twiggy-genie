import { healthSchema, type HealthResponse } from "@twiggy/shared";
export async function getHealth(signal: AbortSignal): Promise<HealthResponse> {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  const response = await fetch(new URL("/health", base), { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Health check failed");
  return healthSchema.parse(await response.json());
}
