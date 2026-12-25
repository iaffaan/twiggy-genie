"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  browserApprovalResponseSchema,
  formatCustomerTime,
  pendingApprovalResponseSchema,
  rejectApprovalResponseSchema,
  type PendingApprovalResponse,
} from "@twiggy/shared";
import { AccountError, call, feedback } from "../../../lib/account";

export default function ApprovePage() {
  const [state, setState] = useState<PendingApprovalResponse>();
  const [needsAuth, setNeedsAuth] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");

  const load = useCallback(async () => {
    setNotice("");
    setNeedsAuth(false);
    try {
      const response = await call("orders/approvals/pending", "GET");
      const parsed = pendingApprovalResponseSchema.parse(await response.json());
      setState(parsed);
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) {
        setNeedsAuth(true);
      } else {
        setNotice(feedback(error));
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    call("orders/approvals/pending", "GET").then(
      async (response) => {
        const parsed = pendingApprovalResponseSchema.parse(await response.json());
        if (active) setState(parsed);
      },
      (error: unknown) => {
        if (!active) return;
        if (error instanceof AccountError && error.status === 401) {
          setNeedsAuth(true);
        } else {
          setNotice(feedback(error));
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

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
      await load();
    } catch (error) {
      setPassword("");
      if (error instanceof AccountError && error.status === 401) {
        setNeedsAuth(true);
      } else {
        setNotice(feedback(error));
        if (error instanceof AccountError && error.status === 409) {
          await load();
        }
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
      setState({ status: "NONE" });
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) {
        setNeedsAuth(true);
      } else {
        setNotice(feedback(error));
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  if (needsAuth) {
    return (
      <section className="panel text-center" role="status">
        <h1>Sign in required</h1>
        <p>Sign in with your registered Twiggy account to review high-value approvals.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link className="primary inline-block no-underline" href="/login">
            Sign in
          </Link>
          <Link className="self-center px-4 py-2" href="/chat">
            Back to chat
          </Link>
        </div>
      </section>
    );
  }

  if (!state) {
    return (
      <section className="panel text-center" role="status">
        <p>{notice || "Checking pending high-value approvals…"}</p>
        {notice && (
          <button className="primary" onClick={() => void load()}>
            Retry
          </button>
        )}
      </section>
    );
  }

  if (rejected && state.status === "NONE") {
    return (
      <section className="panel text-center" role="status">
        <h1>Order rejected</h1>
        <p>This high-value preview was invalidated. Your cart has not been changed.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link className="primary inline-block no-underline" href="/chat">
            Back to chat
          </Link>
          <Link className="self-center px-4 py-2" href="/profile">
            Back to profile
          </Link>
        </div>
      </section>
    );
  }

  if (state.status === "NONE") {
    return (
      <section className="panel text-center" role="status">
        <h1>No pending approvals</h1>
        <p>You have no high-value simulated orders above ₹2,000 awaiting approval.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link className="primary inline-block no-underline" href="/chat">
            Back to chat
          </Link>
          <button
            type="button"
            className="self-center rounded-xl border border-stone-300 px-4 py-2 font-semibold"
            onClick={() => void load()}
          >
            Refresh
          </button>
          <Link className="self-center px-4 py-2" href="/profile">
            Back to profile
          </Link>
        </div>
      </section>
    );
  }

  if (state.status === "EXPIRED") {
    return (
      <section className="panel text-center" role="alert">
        <h1>Preview expired</h1>
        <p>
          The ₹{state.amount} preview expired at {formatCustomerTime(new Date(state.expiresAt))}.
          Request a new order preview before approving.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link className="primary inline-block no-underline" href="/chat">
            Back to chat
          </Link>
          <Link className="self-center px-4 py-2" href="/profile">
            Back to profile
          </Link>
        </div>
      </section>
    );
  }

  if (state.status === "INVALIDATED") {
    return (
      <section className="panel text-center" role="alert">
        <h1>Preview no longer valid</h1>
        <p>{state.message}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link className="primary inline-block no-underline" href="/chat">
            Back to chat
          </Link>
          <Link className="self-center px-4 py-2" href="/profile">
            Back to profile
          </Link>
        </div>
      </section>
    );
  }

  const expiryIst = formatCustomerTime(new Date(state.expiresAt));
  const alreadyApproved = state.status === "APPROVED";

  return (
    <section className="panel space-y-6">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1>{alreadyApproved ? "High-value order approved" : "Approve high-value order"}</h1>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-900">
              Simulated order
            </span>
            <Link className="text-sm font-bold text-orange-800" href="/chat">
              Back to chat
            </Link>
          </div>
        </div>
        <p className="mb-0">
          Orders above ₹2,000 require separate account verification. No real payment will be
          charged.
        </p>
      </div>

      <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-950">
        <strong>Additional approval warning:</strong> Review every item and the final total of{" "}
        <strong>₹{state.total}</strong>. Approval expires at <strong>{expiryIst}</strong>.
      </div>

      <div className="space-y-3 rounded-2xl border border-stone-200 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">{state.restaurant.name}</h2>
            <small>
              Delivery: {state.delivery.city}
              {state.delivery.label ? ` (${state.delivery.label})` : ""}
              {state.delivery.simulated ? " · Simulated location" : ""}
            </small>
          </div>
          <span className="text-xs font-semibold text-stone-600">
            Cart v{state.cartVersion} · ETA {state.etaMinutes} min
          </span>
        </div>

        <ul className="divide-y divide-stone-100 border-t border-stone-200 pt-2">
          {state.items.map((item) => (
            <li key={item.dishId} className="flex items-center justify-between gap-4 py-2 text-sm">
              <span>
                {item.name} × {item.quantity}{" "}
                <span className="text-stone-500">
                  ({item.dishId}, ₹{item.unitPrice} each)
                </span>
              </span>
              <span className="font-semibold">₹{item.subtotal}</span>
            </li>
          ))}
        </ul>

        <dl className="space-y-1 border-t border-stone-200 pt-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-stone-600">Subtotal</dt>
            <dd>₹{state.subtotal}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-stone-600">Delivery fee</dt>
            <dd>₹{state.deliveryFee}</dd>
          </div>
          <div className="flex justify-between text-base font-black">
            <dt>Final order total</dt>
            <dd>₹{state.total}</dd>
          </div>
        </dl>
      </div>

      {notice && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900">
          {notice}
        </div>
      )}

      {alreadyApproved ? (
        <div
          role="status"
          className="space-y-3 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-950"
        >
          <p className="m-0">
            Approval recorded for <strong>₹{state.total}</strong>. Return to your checkout session
            to complete placement before <strong>{expiryIst}</strong>.
          </p>
          <Link className="primary inline-block no-underline" href="/chat">
            Back to chat
          </Link>
        </div>
      ) : (
        <form onSubmit={approve} className="space-y-4">
          <label className="block">
            Account email
            <input
              name="email"
              type="email"
              required
              autoComplete="username"
              placeholder="you@example.com"
            />
          </label>
          <label className="block">
            Password (fresh verification)
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-3 pt-2">
            <button type="submit" disabled={busy} className="primary flex-1">
              {busy ? "Verifying…" : `Approve ₹${state.total} order`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void reject()}
              className="rounded-xl border border-stone-300 px-5 py-3 font-bold text-stone-800 hover:bg-stone-100"
            >
              Reject order
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
