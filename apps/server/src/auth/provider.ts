import { createClient, type Session } from "@supabase/supabase-js";
import { setting } from "@twiggy/database";
import type { Credentials } from "@twiggy/shared";
import { z } from "zod";
function auth() {
  const url = setting("SUPABASE_URL"),
    key = setting("SUPABASE_PUBLISHABLE_KEY");
  if (
    !url ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) ||
    !key?.startsWith("sb_publishable_")
  )
    throw new Error("Missing Auth settings");
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "pkce",
    },
  }).auth;
}
function session(value: Session | null) {
  if (!value) return null;
  return { access: value.access_token, refresh: value.refresh_token, seconds: value.expires_in };
}
export const provider = {
  async signup(input: Credentials, origin: string) {
    const { data, error } = await auth().signUp({
      ...input,
      options: { emailRedirectTo: origin + "/login" },
    });
    if (error?.status === 429) return "limited" as const;
    if (error && !["user_already_exists", "email_exists"].includes(error.code ?? ""))
      return "rejected" as const;
    return session(data.session) ?? ("confirm" as const);
  },
  async login(input: Credentials) {
    const { data, error } = await auth().signInWithPassword(input);
    if (error?.code === "email_not_confirmed") return "confirm" as const;
    if (error?.status === 429) return "limited" as const;
    return session(data.session);
  },
  async refresh(token: string) {
    const { data } = await auth().refreshSession({ refresh_token: token });
    return session(data.session);
  },
  async verify(access: string) {
    const { data, error } = await auth().getUser(access);
    if (error || !data.user?.email_confirmed_at || !data.user.email || data.user.is_anonymous)
      return null;
    return z.uuid().safeParse(data.user.id).data ?? null;
  },
  async logout(access: string) {
    const { error } = await auth().admin.signOut(access, "local");
    return !error;
  },
};
export type Provider = typeof provider;
