import { apiErrorSchema, profileResponseSchema, type ProfileUpdate } from "@twiggy/shared";

const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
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
    response = await fetch(new URL("/api/" + path, base), {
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
