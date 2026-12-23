import Link from "next/link";
import { HealthStatus } from "../components/health-status";
export default function Home() {
  return (
    <main className="mx-auto flex min-h-svh max-w-5xl flex-col px-6 py-7 sm:px-12 sm:py-10">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xl font-black tracking-tight">
          <span
            className="grid size-8 place-items-center rounded-xl bg-orange-600 text-white"
            aria-hidden
          >
            ✦
          </span>
          Twiggy
        </div>
        <span className="rounded-full border border-orange-200 bg-orange-100/50 px-3 py-1.5 text-xs font-semibold text-orange-900">
          Phase 3 · In development
        </span>
      </header>
      <section className="my-auto flex flex-col items-center py-12 text-center">
        <svg
          viewBox="0 0 240 178"
          className="w-48 sm:w-60"
          aria-hidden="true"
          fill="none"
          stroke="#382318"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <ellipse cx="119" cy="163" rx="74" ry="7" stroke="none" fill="#f2dec6" />
          <path d="M136 87 201 15M153 90l63-58" strokeWidth="7" />
          <path d="M48 94Q52 55 85 64Q102 39 127 62Q160 51 184 93" fill="#ffca53" />
          <path d="M69 86q16-30 34-7t33 0q10-10 23 5M86 87q6-10 13 0" />
          <path d="M98 146v13q22 6 44 0v-13" fill="#f95e24" />
          <path d="M43 93c14 86 140 86 154 0Z" fill="#ff7038" />
          <rect x="37" y="87" width="166" height="12" rx="6" fill="#ff9a55" />
          <path d="M92 119v4m56-4v4" strokeWidth="7" />
          <path d="M111 124q9 12 18 0" />
          <path d="M75 128h7m76 0h7" stroke="#ffb391" strokeWidth="6" />
          <path
            d="M86 44C67 31 99 26 84 13m31 26c-15-11 13-17 4-32m23 37c-11-9 11-13 6-23"
            stroke="#ee6025"
          />
          <path
            d="M35 23q1 19 17 20-16 2-17 20-3-18-18-20 15-1 18-20Zm179 86q1 12 12 14-11 1-12 14-2-13-12-14 10-2 12-14Z"
            fill="#ffc649"
            strokeWidth="3"
          />
        </svg>
        <h1 className="mt-4 text-[clamp(2.5rem,8vw,5rem)] leading-tight font-black tracking-[-0.065em]">
          Twiggy <span className="text-orange-600">Genie</span>
        </h1>
        <p className="mt-3 max-w-md text-lg leading-relaxed text-stone-600">
          A food ordering assistant that will help you find meals that fit your taste, diet and
          budget.
        </p>
        <nav className="mt-6 flex flex-wrap items-center justify-center gap-5 font-semibold text-orange-800">
          <Link href="/login">Sign in</Link>
          <Link className="rounded-xl bg-orange-700 px-5 py-3 text-white" href="/signup">
            Create account
          </Link>
          <Link href="/profile">Profile</Link>
        </nav>
        <HealthStatus />
      </section>
    </main>
  );
}
