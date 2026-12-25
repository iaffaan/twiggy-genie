"use client";

export function EditorialLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="genie-card mx-auto flex w-fit items-center gap-3 px-4 py-2.5 shadow-[2px_2px_0_#141414]"
    >
      <span
        aria-hidden="true"
        className="inline-flex h-5 items-end gap-1 rounded-full bg-[#EED8FF] px-2 py-1"
      >
        <span className="genie-eq-bar genie-eq-bar-1 bg-[#141414]" />
        <span className="genie-eq-bar genie-eq-bar-2 bg-[#1652F0]" />
        <span className="genie-eq-bar genie-eq-bar-3 bg-[#F9A83B]" />
      </span>
      <span className="text-xs font-bold tracking-tight text-[#141414]">{label}</span>
    </div>
  );
}
