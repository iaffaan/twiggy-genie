"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { profile as loadProfile } from "../lib/account";

type AuthState = "checking" | "signed_in" | "signed_out";

function useSessionState(): AuthState {
  const [state, setState] = useState<AuthState>("checking");
  useEffect(() => {
    let active = true;
    loadProfile().then(
      () => {
        if (active) setState("signed_in");
      },
      () => {
        if (active) setState("signed_out");
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return state;
}

export function HomeShell() {
  const auth = useSessionState();

  return (
    <main className="genie-shell mx-auto flex min-h-svh max-w-5xl flex-col px-6 py-7 sm:px-12 sm:py-10">
      <header className="flex items-center justify-between gap-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-[#141414]"
        >
          <span
            className="grid size-8 place-items-center rounded-xl border-[1.5px] border-[#141414] bg-[#1652F0] text-sm text-white shadow-[2px_2px_0_#141414]"
            aria-hidden="true"
          >
            ✦
          </span>
          <span>Twiggy</span>
        </Link>

        <nav aria-label="Account navigation" className="flex items-center gap-3">
          {auth === "signed_in" ? (
            <>
              <Link
                href="/chat"
                className="rounded-xl px-3.5 py-2 text-sm font-semibold text-[#141414] hover:underline hover:underline-offset-4"
              >
                Chat
              </Link>
              <Link
                href="/profile"
                className="rounded-xl border-[1.5px] border-[#141414] bg-white px-4 py-2 text-sm font-bold text-[#141414] shadow-[2px_2px_0_#141414] transition-transform hover:-translate-y-0.5"
              >
                Profile
              </Link>
            </>
          ) : auth === "signed_out" ? (
            <>
              <Link
                href="/login"
                className="rounded-xl px-3.5 py-2 text-sm font-semibold text-[#141414] hover:underline hover:underline-offset-4"
              >
                Sign in
              </Link>
              <Link href="/signup" className="genie-cta px-4 py-2 text-sm font-bold">
                Create account
              </Link>
            </>
          ) : (
            <div
              className="h-9 w-28 animate-pulse rounded-xl border border-[#E5E4DA] bg-white"
              aria-hidden="true"
            />
          )}
        </nav>
      </header>

      <section className="my-auto flex flex-col items-center py-14 text-center sm:py-20">
        <svg
          viewBox="0 0 240 178"
          className="w-48 sm:w-56"
          aria-hidden="true"
          fill="none"
          stroke="#141414"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <ellipse cx="119" cy="163" rx="74" ry="7" stroke="none" fill="#E5E4DA" />
          <path d="M136 87 201 15M153 90l63-58" strokeWidth="7" />
          <path d="M48 94Q52 55 85 64Q102 39 127 62Q160 51 184 93" fill="#F9A83B" />
          <path d="M69 86q16-30 34-7t33 0q10-10 23 5M86 87q6-10 13 0" />
          <path d="M98 146v13q22 6 44 0v-13" fill="#1652F0" />
          <path d="M43 93c14 86 140 86 154 0Z" fill="#EED8FF" />
          <rect x="37" y="87" width="166" height="12" rx="6" fill="#F9A83B" />
          <path d="M92 119v4m56-4v4" strokeWidth="7" />
          <path d="M111 124q9 12 18 0" />
          <path d="M75 128h7m76 0h7" stroke="#F9A83B" strokeWidth="6" />
          <path
            d="M86 44C67 31 99 26 84 13m31 26c-15-11 13-17 4-32m23 37c-11-9 11-13 6-23"
            stroke="#1652F0"
          />
          <path
            d="M35 23q1 19 17 20-16 2-17 20-3-18-18-20 15-1 18-20Zm179 86q1 12 12 14-11 1-12 14-2-13-12-14 10-2 12-14Z"
            fill="#F9A83B"
            strokeWidth="3"
          />
        </svg>

        <h1 className="mt-5 text-[clamp(2.6rem,8vw,5rem)] leading-[1.04] font-extrabold tracking-[-0.05em] text-[#141414]">
          Twiggy <span className="genie-serif font-normal text-[#1652F0]">Genie</span>
        </h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-[#525148] sm:text-lg">
          Order food naturally in English, Hindi, or Hinglish—matched to your diet, allergies,
          delivery time, and budget.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
          {auth === "signed_in" ? (
            <Link href="/chat" className="genie-cta px-7 py-3.5 text-base font-bold">
              Open Genie Chat
            </Link>
          ) : auth === "signed_out" ? (
            <>
              <Link href="/signup" className="genie-cta px-6 py-3 text-base font-bold">
                Create account
              </Link>
              <Link
                href="/login"
                className="rounded-xl border-[1.5px] border-[#141414] bg-white px-6 py-3 text-base font-bold text-[#141414] shadow-[2px_2px_0_#141414] transition-transform hover:-translate-y-0.5"
              >
                Sign in
              </Link>
            </>
          ) : (
            <div
              className="h-12 w-44 animate-pulse rounded-xl border border-[#E5E4DA] bg-white"
              aria-hidden="true"
            />
          )}
        </div>
      </section>
    </main>
  );
}
