"use client";
import Link from "next/link";
import type { CartSnapshot } from "../../lib/agent-stream";

export function CartPanel({
  cart,
  loading,
  error,
  onRefresh,
  onCloseMobile,
}: {
  cart: CartSnapshot | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onCloseMobile?: () => void;
}) {
  return (
    <aside aria-label="Live cart" className="flex h-full flex-col bg-[#FCFBF2] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E4DA] pb-3">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="https://img.icons8.com/clouds/1200/food-cart.jpg"
            alt=""
            aria-hidden="true"
            width={36}
            height={36}
            decoding="async"
            className="size-9 shrink-0 rounded-lg border-[1.5px] border-[#141414] bg-white object-contain p-0.5 shadow-[2px_2px_0_#141414]"
          />
          <h2 className="genie-serif text-2xl leading-none text-[#141414]">Your cart</h2>
          {cart && (
            <span className="genie-micro rounded-full bg-[#EED8FF] px-2 py-0.5 text-[#141414]">
              v{cart.version}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh cart"
            className="genie-micro cursor-pointer rounded-lg border border-[#E5E4DA] bg-white px-2.5 py-1.5 text-[#141414] hover:border-[#141414] disabled:opacity-50"
          >
            {loading ? "Sync…" : "Refresh"}
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close cart drawer"
              className="genie-micro cursor-pointer rounded-lg border border-[#141414] bg-white px-2.5 py-1.5 text-[#141414] lg:hidden"
            >
              Close
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
        >
          {error}
        </div>
      )}

      {loading && !cart ? (
        <div className="mt-4 space-y-3" aria-busy="true" aria-label="Loading cart">
          <div className="h-20 animate-pulse rounded-xl border border-[#E5E4DA] bg-white" />
          <div className="h-14 animate-pulse rounded-xl border border-[#E5E4DA] bg-white" />
        </div>
      ) : !cart || cart.items.length === 0 ? (
        <div className="genie-card mt-4 p-5 text-center">
          <svg
            viewBox="0 0 120 88"
            className="mx-auto w-24"
            aria-hidden="true"
            fill="none"
            stroke="#141414"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <ellipse cx="60" cy="76" rx="38" ry="6" fill="#E5E4DA" stroke="none" />
            <path d="M24 44c4 22 68 22 72 0Z" fill="#EED8FF" />
            <rect x="20" y="39" width="80" height="8" rx="4" fill="#F9A83B" />
            <path
              d="M46 27c-5-6 5-10 1-16m13 16c-5-6 5-10 1-16m13 16c-5-6 5-10 1-16"
              stroke="#1652F0"
            />
            <circle cx="96" cy="24" r="4" fill="#F9A83B" strokeWidth="2" />
            <circle cx="24" cy="28" r="3" fill="#1652F0" stroke="none" />
          </svg>
          <p className="genie-serif mt-2 text-2xl text-[#141414]">Empty basket</p>
          <p className="mt-1 text-xs leading-relaxed text-[#525148]">
            Your dishes will land right here with live INR totals and ETA.
          </p>
          <p className="mt-3 rounded-lg border border-dashed border-[#E5E4DA] bg-[#FCFBF2] px-2.5 py-1.5 text-[11px] font-medium text-[#141414]">
            Try: “Spicy veg under ₹300”
          </p>
          {cart && (
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {cart.defaultBudget !== null && (
                <span className="genie-micro rounded-full border border-[#E5E4DA] bg-[#FCFBF2] px-2.5 py-0.5 text-[#525148]">
                  Profile ₹{cart.defaultBudget}
                </span>
              )}
              {cart.explicitBudget !== null && (
                <span className="genie-micro rounded-full bg-[#F9A83B] px-2.5 py-0.5 text-[#141414]">
                  Cap ₹{cart.explicitBudget}
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col gap-3 overflow-y-auto">
          {cart.restaurant && (
            <div className="genie-card p-3.5">
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-lg border border-[#E5E4DA] bg-[#FCFBF2] text-base"
                >
                  🍽
                </span>
                <div className="min-w-0 flex-1">
                  <p className="genie-micro text-[#525148]">Restaurant</p>
                  <p className="mt-0.5 truncate text-sm font-bold text-[#141414]">
                    {cart.restaurant.name ?? cart.restaurant.id}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#525148]">
                    <span className="font-mono text-[11px]">{cart.restaurant.id}</span>
                    {cart.etaMinutes !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#E5E4DA] bg-[#FCFBF2] px-2 py-0.5 text-[11px] font-semibold text-[#141414]">
                        <span aria-hidden="true">⏱</span>
                        {cart.etaMinutes} min
                      </span>
                    )}
                    {cart.restaurant.isOpen === false && (
                      <span className="genie-micro rounded bg-[#F9A83B] px-1.5 py-0.5 text-[#141414]">
                        Closed
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          <ul className="space-y-2" aria-label="Cart items">
            {cart.items.map((item) => (
              <li key={item.dishId} className="genie-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#141414]">
                      {item.name ?? item.dishId}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#525148]">
                      {item.dishId} × {item.quantity}
                      {item.unitPrice !== null ? ` · ₹${item.unitPrice} each` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-[#141414]">
                    {item.subtotal !== null ? `₹${item.subtotal}` : "—"}
                  </span>
                </div>
                {!item.eligible && (
                  <p className="mt-2 rounded-lg bg-[#F9A83B]/25 px-2 py-1 text-[11px] font-semibold text-[#141414]">
                    Ineligible: {item.reasons.join(", ") || "check restrictions"}
                  </p>
                )}
              </li>
            ))}
          </ul>

          {/* Budget & High-Value Safety Indicators */}
          <div className="flex flex-wrap gap-1.5">
            {cart.explicitBudget !== null && (
              <span className="genie-micro rounded-full bg-[#F9A83B] px-2.5 py-1 text-[#141414]">
                Cap ₹{cart.explicitBudget}
              </span>
            )}
            {cart.defaultBudget !== null && (
              <span className="genie-micro rounded-full border border-[#E5E4DA] bg-white px-2.5 py-1 text-[#525148]">
                Default ₹{cart.defaultBudget}
              </span>
            )}
            {cart.exceedsDefaultBudget && (
              <span className="genie-micro rounded-full bg-[#F9A83B] px-2.5 py-1 text-[#141414]">
                Over default budget
              </span>
            )}
            {cart.exceedsExplicitBudget && (
              <span className="genie-micro rounded-full border border-[#991B1B] bg-[#FEF2F2] px-2.5 py-1 text-[#991B1B]">
                Over cap
              </span>
            )}
            {cart.requiresHighValueApproval && (
              <span className="genie-micro rounded-full border border-[#141414] bg-[#F9A83B] px-2.5 py-1 text-[#141414]">
                Approval required &gt; ₹2,000
              </span>
            )}
          </div>

          {(cart.requiresHighValueApproval || cart.total > 2000) && (
            <div className="genie-card-active space-y-2.5 p-3.5 text-xs leading-relaxed text-[#141414]">
              <p>
                Orders above <strong>₹2,000</strong> require independent password re-verification
                before placement. Never share passwords in chat.
              </p>
              <Link
                href="/approve"
                className="genie-cta inline-flex items-center px-3.5 py-2 text-xs font-bold"
              >
                Complete approval at /approve
              </Link>
            </div>
          )}

          {cart.warnings.length > 0 && (
            <div className="space-y-1">
              {cart.warnings.map((w, idx) => (
                <p
                  key={`${w.code}-${w.dishId ?? idx}`}
                  className="rounded-lg border border-[#E5E4DA] bg-white px-2.5 py-1.5 text-[11px] text-[#525148]"
                >
                  <span className="font-mono font-bold text-[#141414]">{w.code}</span>
                  {w.message ? ` — ${w.message}` : w.dishId ? ` (${w.dishId})` : ""}
                </p>
              ))}
            </div>
          )}

          <div className="genie-card-active mt-auto p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="genie-micro text-[#525148]">Bill summary</span>
              <span aria-hidden="true" className="text-sm">
                🧾
              </span>
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#525148]">
                <dt>
                  Subtotal ({cart.itemCount} {cart.itemCount === 1 ? "item" : "items"})
                </dt>
                <dd className="font-semibold text-[#141414]">₹{cart.subtotal}</dd>
              </div>
              <div className="flex justify-between text-[#525148]">
                <dt>Delivery fee</dt>
                <dd className="font-semibold text-[#141414]">₹{cart.deliveryFee}</dd>
              </div>
              <div className="flex justify-between border-t border-dashed border-[#141414]/30 pt-2 text-base font-extrabold text-[#141414]">
                <dt>Total</dt>
                <dd>₹{cart.total}</dd>
              </div>
            </dl>
            <p className="mt-2.5 text-[11px] text-[#525148]">
              {cart.checkoutEligible
                ? "Eligible for preview only. Say “Order kar do” in chat to review before confirming."
                : "Not yet eligible for checkout preview."}
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}
