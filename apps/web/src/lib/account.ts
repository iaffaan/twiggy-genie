import { apiErrorSchema, profileResponseSchema, type ProfileUpdate } from "@twiggy/shared";

const configuredApiBase = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");

/**
 * Resolves browser API URLs cleanly:
 * - Uses `NEXT_PUBLIC_API_URL` when explicitly set.
 * - In production without `NEXT_PUBLIC_API_URL`, returns relative `/api/...` paths so Next.js
 *   rewrites (Vercel -> Render via `API_ORIGIN`) keep `SameSite=Strict` cookies same-origin.
 * - In local dev/test without `NEXT_PUBLIC_API_URL`, defaults to `http://localhost:4000`.
 */
export function buildApiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (configuredApiBase) return `${configuredApiBase}${normalized}`;
  if (process.env.NODE_ENV === "production") return normalized;
  return `http://localhost:4000${normalized}`;
}

export class AccountError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function call(path: string, method = "POST", payload?: unknown) {
  let response: Response;
  try {
    response = await fetch(buildApiUrl("/api/" + path.replace(/^\/+/, "")), {
      method,
      credentials: "include",
      cache: "no-store",
      ...(payload
        ? { body: JSON.stringify(payload), headers: { "Content-Type": "application/json" } }
        : {}),
    });
  } catch {
    throw new AccountError("Cannot reach Twiggy. Check your connection and try again.", 0);
  }
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new AccountError(
      error.data?.error.message ?? "Request failed. Please try again.",
      response.status,
    );
  }
  return response;
}
let renewal: Promise<Response> | undefined;
export async function profile(update?: ProfileUpdate) {
  const send = () => call("profile", update ? "PATCH" : "GET", update);
  const result = await send().catch(async (error) => {
    if (!(error instanceof AccountError) || error.status !== 401) throw error;
    renewal ??= call("auth/refresh").finally(() => {
      renewal = undefined;
    });
    await renewal;
    return send();
  });
  return profileResponseSchema.parse(await result.json());
}
export function feedback(error: unknown) {
  return error instanceof AccountError
    ? error.message
    : "We could not finish your request. Please try again.";
}
