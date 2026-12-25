"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  browserApprovalResponseSchema,
  formatCustomerTime,
  pendingApprovalResponseSchema,
  rejectApprovalResponseSchema,
  type PendingApprovalResponse,
} from "@twiggy/shared";
import { AccountError, call, feedback } from "../../lib/account";
import { EditorialLoader } from "./editorial-loader";

export function ApprovalsDrawer({
  state,
  loading,
  onStateChange,
  onRefresh,
  onClose,
}: {
  state: PendingApprovalResponse | null;
  loading: boolean;
  onStateChange: (next: PendingApprovalResponse) => void;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [rejected, setRejected] = useState(false);
  const [busy, setBusy] = useState(false);

  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state || (state.status !== "PENDING" && state.status !== "CHALLENGED")) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    if (!email || !password) {
      setNotice("Enter your account email and password to approve this order.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const response = await call("orders/approvals/approve", "POST", {
        previewId: state.previewId,
        amount: state.total,
        email,
        password,
      });
      browserApprovalResponseSchema.parse(await response.json());
      setPassword("");
      await onRefresh();
    } catch (error) {
      setPassword("");
      setNotice(feedback(error));
      if (error instanceof AccountError && error.status === 409) {
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    if (!state || (state.status !== "PENDING" && state.status !== "CHALLENGED")) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await call("orders/approvals/reject", "POST", {
        previewId: state.previewId,
      });
      rejectApprovalResponseSchema.parse(await response.json());
      setPassword("");
      setRejected(true);
      onStateChange(pendingApprovalResponseSchema.parse({ status: "NONE" }));
    } catch (error) {
      setNotice(feedback(error));
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="High-value approvals"
    >
      <button
        type="button"
        aria-label="Close approvals backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-[#141414]/45"
      />
      <div className="genie-card-active genie-enter relative z-10 max-h-[90svh] w-full max-w-lg overflow-y-auto p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E4DA] pb-3.5">
          <div>
            <p className="genie-micro text-[#525148]">Independent verification</p>
            <h2 className="genie-serif mt-0.5 text-3xl leading-tight text-[#141414]">
              High-value approvals
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close approvals panel"
            className="genie-micro cursor-pointer rounded-lg border border-[#141414] bg-white px-2.5 py-1.5 text-[#141414] hover:bg-[#FCFBF2]"
          >
            Close
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {loading && !state ? (
            <div className="py-8">
              <EditorialLoader label="Checking pending approvals…" />
            </div>
          ) : rejected && state?.status === "NONE" ? (
            <div className="genie-card bg-[#FCFBF2] p-4 text-center" role="status">
              <p className="text-sm font-bold text-[#141414]">Order rejected</p>
              <p className="mt-1 text-xs text-[#525148]">
                This high-value preview was invalidated. Your cart was not changed.
              </p>
            </div>
          ) : !state || state.status === "NONE" ? (
            <div className="genie-card bg-[#FCFBF2] p-5 text-center" role="status">
              <p className="genie-serif text-2xl text-[#141414]">All clear</p>
              <p className="mt-1 text-xs text-[#525148]">
                No simulated orders above ₹2,000 are awaiting approval.
              </p>
              <button
                type="button"
                onClick={() => void onRefresh()}
                disabled={loading}
                className="genie-micro mt-3 cursor-pointer rounded-lg border border-[#141414] bg-white px-3 py-1.5 text-[#141414] hover:bg-[#EED8FF]"
              >
                {loading ? "Checking…" : "Refresh"}
              </button>
            </div>
          ) : state.status === "EXPIRED" ? (
            <div
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]"
              role="alert"
            >
              Preview for <strong>₹{state.amount}</strong> expired at{" "}
              <strong>{formatCustomerTime(new Date(state.expiresAt))}</strong>. Request a fresh
              order preview in chat.
            </div>
          ) : state.status === "INVALIDATED" ? (
            <div
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]"
              role="alert"
            >
              {state.message}
            </div>
          ) : (
            <>
              <div className="rounded-xl border-[1.5px] border-[#141414] bg-[#F9A83B]/25 p-3.5 text-xs leading-relaxed text-[#141414]">
                <strong>Approval required:</strong> Review the items and total of{" "}
                <strong>₹{state.total}</strong>. Expires at{" "}
                <strong>{formatCustomerTime(new Date(state.expiresAt))}</strong>. Never share your
                password in chat—this form calls the cookie-only approval endpoint directly.
              </div>

              <div className="genie-card p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-[#141414]">{state.restaurant.name}</p>
                  <span className="genie-micro text-[#525148]">
                    v{state.cartVersion} · {state.etaMinutes} min
                  </span>
                </div>
                <ul className="mt-2 space-y-1 border-t border-[#E5E4DA] pt-2 text-xs">
                  {state.items.map((item) => (
                    <li key={item.dishId} className="flex justify-between gap-2">
                      <span>
                        {item.name} × {item.quantity}
                      </span>
                      <span className="font-semibold">₹{item.subtotal}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex justify-between border-t border-dashed border-[#E5E4DA] pt-2 text-sm font-extrabold text-[#141414]">
                  <span>Final total</span>
                  <span>₹{state.total}</span>
                </div>
              </div>

              {notice && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
                >
                  {notice}
                </div>
              )}

              {state.status === "APPROVED" ? (
                <div
                  role="status"
                  className="rounded-xl border-[1.5px] border-[#141414] bg-[#EED8FF] p-3.5 text-xs font-semibold text-[#141414]"
                >
                  Approval recorded for ₹{state.total}. Close this panel and confirm placement in
                  chat before {formatCustomerTime(new Date(state.expiresAt))}.
                </div>
              ) : (
                <form onSubmit={approve} className="space-y-3">
                  <label className="block text-xs font-bold text-[#141414]">
                    Account email
                    <input
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      placeholder="you@example.com"
                      className="mt-1 block w-full rounded-xl border border-[#E5E4DA] bg-white px-3 py-2.5 text-sm font-normal text-[#141414]"
                    />
                  </label>
                  <label className="block text-xs font-bold text-[#141414]">
                    Password (fresh verification)
                    <input
                      name="password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="mt-1 block w-full rounded-xl border border-[#E5E4DA] bg-white px-3 py-2.5 text-sm font-normal text-[#141414]"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={busy}
                      className="genie-cta flex-1 cursor-pointer px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                    >
                      {busy ? "Verifying…" : `Approve ₹${state.total} order`}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void reject()}
                      className="cursor-pointer rounded-xl border-[1.5px] border-[#141414] bg-white px-4 py-2.5 text-xs font-bold text-[#141414] hover:bg-[#FCFBF2] disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          <div className="flex items-center justify-between border-t border-[#E5E4DA] pt-3 text-xs">
            <span className="text-[#525148]">Cookie-only verification · No passwords in chat</span>
            <Link href="/approve" className="font-bold text-[#1652F0] underline">
              Open /approve
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
