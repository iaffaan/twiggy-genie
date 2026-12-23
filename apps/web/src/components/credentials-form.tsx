"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { signupSchema, loginSchema } from "@twiggy/shared";
import { call, feedback } from "../lib/account";

export function CredentialsForm({ signup }: { signup: boolean }) {
  const router = useRouter();
  const [show, toggle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = (signup ? signupSchema : loginSchema).safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!data.success) return setNotice("Check your email and password.");
    setBusy(true);
    setNotice("");
    try {
      const result = await call(signup ? "auth/signup" : "auth/login", "POST", data.data);
      if (result.status === 202) setConfirmation(true);
      else router.replace("/profile");
    } catch (error) {
      setNotice(feedback(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel max-w-md">
      <h1>{confirmation ? "Check your inbox" : signup ? "Create your account" : "Welcome back"}</h1>
      {confirmation ? (
        <p role="status">
          If you’re new, follow the confirmation link in your email, then sign in here. Already
          registered? Use your existing password.
        </p>
      ) : (
        <>
          <p>
            {signup
              ? "Save your food preferences and delivery details."
              : "Sign in to manage your food preferences."}
          </p>
          <form className="grid gap-5" onSubmit={submit}>
            <label>
              Email
              <input required type="email" name="email" autoComplete="email" maxLength={254} />
            </label>
            <label>
              Password
              <span className="relative block">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  required
                  minLength={signup ? 8 : 1}
                  maxLength={256}
                  autoComplete={signup ? "new-password" : "current-password"}
                  className="pr-20"
                />
                <button
                  type="button"
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-3 text-sm text-orange-800"
                  onClick={() => toggle(!show)}
                >
                  {show ? "Hide" : "Show"}
                </button>
              </span>
              {signup && <small>Use at least 8 characters.</small>}
            </label>
            {notice && <span role="alert">{notice}</span>}
            <button className="primary" disabled={busy}>
              {busy ? "Working…" : signup ? "Create account" : "Sign in"}
            </button>
          </form>
        </>
      )}
      <div className="mt-6 text-center text-sm">
        {signup ? "Already a member? " : "New to Twiggy? "}
        <Link href={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create an account"}</Link>
      </div>
    </section>
  );
}
