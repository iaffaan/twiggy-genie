"use client";
import Link from "next/link";
import { formatCustomerTime, type AgentPendingCancellation } from "@twiggy/shared";
import type { PublicPendingCheckout } from "../../lib/agent-stream";

export function CheckoutPreviewCard({
  preview,
  disabled,
  onConfirm,
  onCancel,
}: {
  preview: PublicPendingCheckout;
  disabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const isHighValue = preview.requiresHighValueApproval || preview.total > 2000;
  const expiryDisplay = formatCustomerTime(new Date(preview.expiresAt));

  return (
    <section
      aria-label="Order preview awaiting confirmation"
      data-testid="checkout-preview-card"
      className="genie-card-active genie-enter mt-4 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5E4DA] pb-3">
        <div>
          <p className="genie-micro text-[#525148]">Checkout preview · Simulated</p>
          <h3 className="mt-1 text-base font-extrabold text-[#141414]">{preview.restaurantName}</h3>
          <p className="mt-0.5 font-mono text-[11px] text-[#525148]">
            {preview.restaurantId} · Cart v{preview.cartVersion} · ETA {preview.etaMinutes} min
          </p>
        </div>
        <span
          className={`genie-micro rounded-full px-2.5 py-1 text-[#141414] ${
            isHighValue ? "border border-[#141414] bg-[#F9A83B]" : "bg-[#EED8FF]"
          }`}
        >
          {isHighValue ? "Approval > ₹2,000" : "Awaiting confirm"}
        </span>
      </div>

      <ul className="mt-3 space-y-1.5 text-sm" aria-label="Preview items">
        {preview.items.map((item) => (
          <li
            key={item.dishId}
            className="flex items-baseline justify-between gap-3 border-b border-[#E5E4DA]/60 pb-1.5 last:border-b-0"
          >
            <div className="min-w-0">
              <span className="font-semibold text-[#141414]">{item.name}</span>{" "}
              <span className="font-mono text-xs text-[#525148]">
                ({item.dishId}) × {item.quantity} · ₹{item.unitPrice}
              </span>
            </div>
            <span className="shrink-0 font-bold text-[#141414]">₹{item.subtotal}</span>
          </li>
        ))}
      </ul>

      <dl className="mt-3 space-y-1 border-t border-[#E5E4DA] pt-3 text-xs">
        <div className="flex justify-between text-[#525148]">
          <dt>Subtotal</dt>
          <dd className="font-semibold text-[#141414]">₹{preview.subtotal}</dd>
        </div>
        <div className="flex justify-between text-[#525148]">
          <dt>Delivery fee</dt>
          <dd className="font-semibold text-[#141414]">₹{preview.deliveryFee}</dd>
        </div>
        <div className="flex justify-between pt-1 text-base font-extrabold text-[#141414]">
          <dt>Total</dt>
          <dd>₹{preview.total}</dd>
        </div>
      </dl>

      <p className="mt-2.5 text-[11px] font-medium text-[#525148]">
        Expires at <span className="font-semibold text-[#141414]">{expiryDisplay}</span>. No real
        payment will be charged.
      </p>

      {preview.warnings.length > 0 && (
        <div className="mt-2.5 space-y-1">
          {preview.warnings.map((w, idx) => (
            <p
              key={`${w.code}-${w.dishId ?? idx}`}
              className="rounded-lg border border-[#E5E4DA] bg-[#FCFBF2] px-2.5 py-1.5 text-[11px] text-[#141414]"
            >
              <span className="font-mono font-bold">{w.code}</span>
              {w.dishId ? ` (${w.dishId})` : ""}
            </p>
          ))}
        </div>
      )}

      {isHighValue ? (
        <div className="mt-4 space-y-3 rounded-xl border-[1.5px] border-[#141414] bg-[#F9A83B]/25 p-3.5 text-xs leading-relaxed text-[#141414]">
          <p>
            <strong>High-value approval required:</strong> This preview exceeds{" "}
            <strong>₹2,000</strong>. Complete fresh password reauthentication on{" "}
            <strong>/approve</strong> before confirming placement. Never enter passwords in chat.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/approve"
              className="genie-cta inline-flex items-center px-4 py-2 text-xs font-bold"
            >
              Complete approval at /approve
            </Link>
            <button
              type="button"
              disabled={disabled}
              onClick={onCancel}
              className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-white px-4 py-2 text-xs font-bold text-[#141414] hover:bg-[#FCFBF2] disabled:opacity-50"
            >
              Cancel preview
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={disabled}
            onClick={onConfirm}
            className="genie-cta cursor-pointer px-4 py-2.5 text-xs font-bold disabled:opacity-50"
          >
            Confirm &amp; place order
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onCancel}
            className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-white px-4 py-2.5 text-xs font-bold text-[#141414] hover:bg-[#FCFBF2] disabled:opacity-50"
          >
            Cancel / Don&apos;t order
          </button>
        </div>
      )}
    </section>
  );
}

export function CancellationConfirmCard({
  pending,
  disabled,
  onConfirm,
  onKeep,
}: {
  pending: AgentPendingCancellation;
  disabled: boolean;
  onConfirm: () => void;
  onKeep: () => void;
}) {
  const expiryDisplay = formatCustomerTime(new Date(pending.expiresAt));
  return (
    <section
      aria-label="Order cancellation confirmation"
      data-testid="cancellation-confirm-card"
      className="genie-card-active genie-enter mt-4 p-4"
    >
      <p className="genie-micro text-[#525148]">Cancellation confirmation</p>
      <p className="mt-1 text-sm font-bold text-[#141414]">
        Cancel order <span className="font-mono">{pending.orderId.slice(0, 8)}…</span> (₹
        {pending.total}, {pending.status})?
      </p>
      <p className="mt-1 text-[11px] text-[#525148]">
        Expires at <span className="font-semibold text-[#141414]">{expiryDisplay}</span>.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={onConfirm}
          className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-[#991B1B] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          Confirm cancellation
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onKeep}
          className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-white px-4 py-2 text-xs font-bold text-[#141414] hover:bg-[#FCFBF2] disabled:opacity-50"
        >
          Keep order
        </button>
      </div>
    </section>
  );
}
