import Link from "next/link";
import type { ReactNode } from "react";
export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <main className="account mx-auto min-h-svh max-w-3xl px-5 py-9 sm:py-14">
      <Link
        className="mx-auto mb-7 flex w-fit items-center gap-2 text-xl font-black tracking-tight"
        href="/"
      >
        <span
          className="grid size-8 place-items-center rounded-xl bg-orange-600 text-white"
          aria-hidden
        >
          ✦
        </span>
        Twiggy Genie
      </Link>
      {children}
    </main>
  );
}
