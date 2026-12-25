"use client";
import { useEffect, useState } from "react";
import {
  formatCustomerTime,
  preferenceMemoryResetResponseSchema,
  preferenceMemoryResponseSchema,
  type PreferenceMemoryResponse,
} from "@twiggy/shared";
import { AccountError, call, feedback } from "../../lib/account";
import { EditorialLoader } from "../chat/editorial-loader";

export function PreferenceMemorySection({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [memory, setMemory] = useState<PreferenceMemoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const res = await call("preferences/memory", "GET");
        const parsed = preferenceMemoryResponseSchema.parse(await res.json());
        if (!active) return;
        setMemory(parsed);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        if (err instanceof AccountError && err.status === 401) {
          onUnauthorized();
          return;
        }
        setError(feedback(err));
        setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  async function confirmReset() {
    setResetting(true);
    setError("");
    setResetDone(false);
    try {
      const res = await call("preferences/reset", "POST", {});
      const parsed = preferenceMemoryResetResponseSchema.parse(await res.json());
      setMemory(parsed.memory);
      setConfirming(false);
      setResetDone(true);
    } catch (err) {
      if (err instanceof AccountError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(feedback(err));
    } finally {
      setResetting(false);
    }
  }

  return (
    <section aria-labelledby="taste-memory-heading" className="mt-8 border-t border-[#E5E4DA] pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="genie-micro text-[#525148]">Personalization memory</p>
          <h2
            id="taste-memory-heading"
            className="genie-serif mt-0.5 text-3xl font-normal text-[#141414]"
          >
            Taste &amp; Preference Memory
          </h2>
        </div>
        {memory?.hasMemory && !confirming && (
          <button
            type="button"
            disabled={resetting}
            onClick={() => {
              setResetDone(false);
              setError("");
              setConfirming(true);
            }}
            className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-white px-4 py-2 text-xs font-bold text-[#141414] hover:bg-[#FEF2F2] hover:text-[#991B1B]"
          >
            Reset preference memory
          </button>
        )}
      </div>

      <div className="mt-3 rounded-xl border border-[#141414]/20 bg-[#F9A83B]/20 px-4 py-3 text-xs leading-relaxed text-[#141414]">
        <strong>Safety always comes first:</strong> Explicit diet, allergen, city, and budget rules
        always take priority over learned taste preferences. Resetting memory never changes your
        profile safety settings or past order history.
      </div>

      {confirming && (
        <div
          role="alertdialog"
          aria-labelledby="reset-memory-title"
          className="genie-card-active mt-4 p-4"
        >
          <p id="reset-memory-title" className="text-sm font-bold text-[#141414]">
            Clear learned taste preferences?
          </p>
          <p className="mt-1 mb-3 text-xs text-[#525148]">
            Twiggy Genie will forget favorite cuisines, spice hints, and frequent picks from past
            orders. Your diet, allergens, address, and order history stay intact.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={resetting}
              onClick={() => void confirmReset()}
              className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-[#991B1B] px-4 py-2 text-xs font-bold text-white hover:bg-[#7F1D1D] disabled:opacity-60"
            >
              {resetting ? "Resetting…" : "Confirm reset"}
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={() => setConfirming(false)}
              className="cursor-pointer rounded-xl border border-[#E5E4DA] bg-white px-4 py-2 text-xs font-bold text-[#141414] hover:border-[#141414]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {resetDone && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-[#141414]/20 bg-[#EED8FF]/55 px-4 py-2.5 text-xs font-semibold text-[#141414]"
        >
          Preference memory cleared. Your diet, allergen exclusions, address, and order history
          remain unchanged.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-5 py-4">
          <EditorialLoader label="Loading taste memory…" />
        </div>
      ) : !memory || !memory.hasMemory ? (
        <div className="genie-card mt-4 bg-[#FCFBF2] p-5 text-center" data-testid="memory-empty">
          <p className="genie-serif text-2xl text-[#141414]">No learned preferences yet</p>
          <p className="mt-1 mb-0 text-xs text-[#525148]">
            Completed orders help Twiggy Genie suggest closer matches while keeping your hard diet,
            allergen, and budget rules in charge.
          </p>
          {memory?.lastResetAt && (
            <p className="mt-2 mb-0 text-[11px] font-medium text-[#525148]">
              Last reset: {formatCustomerTime(new Date(memory.lastResetAt))}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="memory-populated">
          <div className="genie-card p-4">
            <p className="genie-micro m-0 text-[#525148]">Favorite cuisines</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {memory.favoriteCuisines.length > 0 ? (
                memory.favoriteCuisines.map((c) => (
                  <span
                    key={c.cuisine}
                    className="genie-micro rounded-full bg-[#EED8FF] px-3 py-1 text-[#141414]"
                  >
                    {c.cuisine} · {c.orderCount}
                  </span>
                ))
              ) : (
                <span className="text-xs text-[#525148]">Not enough orders yet</span>
              )}
            </div>
          </div>

          <div className="genie-card p-4">
            <p className="genie-micro m-0 text-[#525148]">Spice &amp; typical budget</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-bold text-[#141414]">
              {memory.preferredSpiceLevel !== null && (
                <span className="genie-micro rounded-full bg-[#F9A83B] px-3 py-1 text-[#141414]">
                  Spice ~{memory.preferredSpiceLevel}/5
                </span>
              )}
              {memory.typicalBudget && (
                <span className="rounded-full border border-[#E5E4DA] bg-[#FCFBF2] px-3 py-1 text-xs font-bold text-[#141414]">
                  Median ₹{memory.typicalBudget.medianTotal} (₹{memory.typicalBudget.minTotal}–₹
                  {memory.typicalBudget.maxTotal})
                </span>
              )}
            </div>
            <p className="mt-2 mb-0 text-[11px] text-[#525148]">
              Based on {memory.basedOnOrders} non-cancelled{" "}
              {memory.basedOnOrders === 1 ? "order" : "orders"}
              {memory.lastResetAt
                ? ` · Since ${formatCustomerTime(new Date(memory.lastResetAt))}`
                : ""}
            </p>
          </div>

          {memory.frequentRestaurants.length > 0 && (
            <div className="genie-card p-4">
              <p className="genie-micro m-0 text-[#525148]">Frequent restaurants</p>
              <ul className="mt-2 space-y-1.5 p-0 text-xs">
                {memory.frequentRestaurants.map((r) => (
                  <li key={r.id} className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold text-[#141414]">
                      {r.name} <span className="font-normal text-[#525148]">({r.cuisine})</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#525148]">
                      ×{r.orderCount}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {memory.frequentDishes.length > 0 && (
            <div className="genie-card p-4">
              <p className="genie-micro m-0 text-[#525148]">Frequent dishes</p>
              <ul className="mt-2 space-y-1.5 p-0 text-xs">
                {memory.frequentDishes.map((d) => (
                  <li key={d.id} className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold text-[#141414]">
                      {d.name} <span className="font-normal text-[#525148]">· ₹{d.unitPrice}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#525148]">
                      ×{d.orderCount}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
