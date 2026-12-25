"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  formatCustomerTime,
  isTerminalOrderStatus,
  orderHistoryResponseSchema,
  type OrderStatus,
  type OrderSummary,
} from "@twiggy/shared";
import { call, feedback } from "../../lib/account";
import {
  consumeOrderSseBuffer,
  createOrderStreamState,
  reduceOrderStreamEvent,
  type OrderStreamState,
} from "../../lib/order-stream";
import { EditorialLoader } from "./editorial-loader";

const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const MAX_RECONNECT_ATTEMPTS = 5;
const DELIVERY_STEPS: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

function stepLabel(status: OrderStatus): string {
  switch (status) {
    case "PLACED":
      return "Placed";
    case "ACCEPTED":
      return "Accepted";
    case "PREPARING":
      return "Preparing";
    case "OUT_FOR_DELIVERY":
      return "Out for delivery";
    case "DELIVERED":
      return "Delivered";
    case "CANCELLED":
      return "Cancelled";
  }
}

function connectionBadge(conn: OrderStreamState["connection"]): {
  label: string;
  dot: string;
} {
  switch (conn) {
    case "live":
      return { label: "Live", dot: "bg-[#EED8FF] genie-dot-pulse" };
    case "reconnecting":
      return { label: "Reconnecting", dot: "bg-[#F9A83B] genie-dot-pulse" };
    case "connecting":
      return { label: "Connecting", dot: "bg-[#EED8FF] genie-dot-pulse" };
    case "delivered":
      return { label: "Delivered", dot: "bg-[#EED8FF]" };
    case "cancelled":
      return { label: "Cancelled", dot: "bg-[#F9A83B]" };
    case "error":
      return { label: "Paused", dot: "bg-[#F9A83B]" };
    default:
      return { label: "Idle", dot: "bg-[#E5E4DA]" };
  }
}

export function OrdersDrawer({ onClose }: { onClose: () => void }) {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [streamState, setStreamState] = useState<OrderStreamState>(createOrderStreamState());

  const abortRef = useRef<AbortController | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cursorRef = useRef<number>(0);

  const loadOrders = useCallback(async () => {
    setListLoading(true);
    setListError("");
    try {
      const res = await call("orders?page=1&limit=10", "GET");
      const parsed = orderHistoryResponseSchema.parse(await res.json());
      setOrders(parsed.items);
      setSelectedId((prev) => {
        if (prev && parsed.items.some((o) => o.orderId === prev)) return prev;
        const active = parsed.items.find((o) => !isTerminalOrderStatus(o.status));
        return active?.orderId ?? parsed.items[0]?.orderId ?? null;
      });
    } catch (err) {
      setListError(feedback(err));
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const res = await call("orders?page=1&limit=10", "GET");
        const parsed = orderHistoryResponseSchema.parse(await res.json());
        if (!active) return;
        setOrders(parsed.items);
        setSelectedId((prev) => {
          if (prev && parsed.items.some((o) => o.orderId === prev)) return prev;
          const activeOrder = parsed.items.find((o) => !isTerminalOrderStatus(o.status));
          return activeOrder?.orderId ?? parsed.items[0]?.orderId ?? null;
        });
        setListLoading(false);
      } catch (err: unknown) {
        if (!active) return;
        setListError(feedback(err));
        setListLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to GET /api/orders/:orderId/stream with bounded Last-Event-ID reconnection.
  useEffect(() => {
    if (!selectedId) return;

    let cancelled = false;
    let attempts = 0;
    cursorRef.current = 0;

    const connect = async () => {
      if (cancelled) return;
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const headers: Record<string, string> = { Accept: "text/event-stream" };
        if (cursorRef.current > 0) {
          headers["Last-Event-ID"] = String(cursorRef.current);
        }
        const url = new URL(`/api/orders/${encodeURIComponent(selectedId)}/stream`, apiBase);
        const res = await fetch(url, {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
          headers,
        });
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }
        attempts = 0;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let rolling = "";
        let reachedTerminal = false;

        try {
          while (!cancelled) {
            const { done, value } = await reader.read();
            if (done) break;
            const parsed = consumeOrderSseBuffer(rolling, decoder.decode(value, { stream: true }));
            rolling = parsed.rest;
            for (const ev of parsed.events) {
              if (ev.type === "terminal") reachedTerminal = true;
              setStreamState((prev) => {
                const next = reduceOrderStreamEvent(prev, ev);
                cursorRef.current = Math.max(cursorRef.current, next.lastEventId);
                return next;
              });
            }
          }
          const tail = decoder.decode();
          if (tail || rolling) {
            const parsed = consumeOrderSseBuffer(rolling, tail + "\n\n");
            for (const ev of parsed.events) {
              if (ev.type === "terminal") reachedTerminal = true;
              setStreamState((prev) => {
                const next = reduceOrderStreamEvent(prev, ev);
                cursorRef.current = Math.max(cursorRef.current, next.lastEventId);
                return next;
              });
            }
          }
        } finally {
          reader.releaseLock();
        }

        if (!cancelled && !reachedTerminal) {
          scheduleReconnect();
        }
      } catch {
        if (!cancelled && !controller.signal.aborted) {
          scheduleReconnect();
        }
      }
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      if (attempts >= MAX_RECONNECT_ATTEMPTS) {
        setStreamState((prev) => ({
          ...prev,
          connection: "error",
          error: {
            code: "RECONNECT_EXHAUSTED",
            message: "Live updates paused after connection retries. Click Refresh to reconnect.",
          },
        }));
        return;
      }
      const delayMs = Math.min(1000 * 2 ** attempts, 16000);
      attempts += 1;
      setStreamState((prev) => ({ ...prev, connection: "reconnecting" }));
      reconnectTimerRef.current = setTimeout(() => {
        void connect();
      }, delayMs);
    };

    void connect();

    return () => {
      cancelled = true;
      abortRef.current?.abort();
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, [selectedId]);

  const badge = connectionBadge(streamState.connection);
  const currentStatus = streamState.status;
  const activeStepIdx = currentStatus ? DELIVERY_STEPS.indexOf(currentStatus) : -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Orders and live tracking"
    >
      <button
        type="button"
        aria-label="Close orders backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-[#141414]/45"
      />
      <div className="genie-card-active genie-enter relative z-10 flex max-h-[90svh] w-full max-w-2xl flex-col overflow-hidden p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E4DA] pb-3.5">
          <div>
            <p className="genie-micro text-[#525148]">Owner-scoped SSE tracking</p>
            <h2 className="genie-serif mt-0.5 text-3xl leading-tight text-[#141414]">
              Your orders
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {selectedId && (
              <span
                role="status"
                aria-live="polite"
                data-testid="order-connection-pill"
                className="genie-pill-dark genie-micro inline-flex items-center gap-2 px-3 py-1.5"
              >
                <span aria-hidden="true" className={`size-2 rounded-full ${badge.dot}`} />
                {badge.label}
              </span>
            )}
            <button
              type="button"
              onClick={() => void loadOrders()}
              disabled={listLoading}
              className="genie-micro cursor-pointer rounded-lg border border-[#E5E4DA] bg-white px-2.5 py-1.5 text-[#141414] hover:border-[#141414]"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close orders panel"
              className="genie-micro cursor-pointer rounded-lg border border-[#141414] bg-white px-2.5 py-1.5 text-[#141414] hover:bg-[#FCFBF2]"
            >
              Close
            </button>
          </div>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto">
          {listError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
            >
              {listError}
            </div>
          )}

          {listLoading && orders.length === 0 ? (
            <div className="py-8">
              <EditorialLoader label="Loading your orders…" />
            </div>
          ) : orders.length === 0 ? (
            <div className="genie-card bg-[#FCFBF2] p-6 text-center">
              <p className="genie-serif text-2xl text-[#141414]">No orders yet</p>
              <p className="mt-1 text-xs text-[#525148]">
                Confirmed simulated orders will stream live updates right here.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Recent orders">
                {orders.map((o) => {
                  const selected = o.orderId === selectedId;
                  return (
                    <button
                      key={o.orderId}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setSelectedId(o.orderId);
                        setStreamState(createOrderStreamState(o.orderId));
                      }}
                      className={`cursor-pointer rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        selected
                          ? "border-[1.5px] border-[#141414] bg-[#EED8FF] font-bold text-[#141414] shadow-[2px_2px_0_#141414]"
                          : "border border-[#E5E4DA] bg-white text-[#525148] hover:border-[#141414]"
                      }`}
                    >
                      <span className="block truncate font-semibold text-[#141414]">
                        {o.restaurant.name} · ₹{o.total}
                      </span>
                      <span className="genie-micro text-[10px]">{o.status}</span>
                    </button>
                  );
                })}
              </div>

              {streamState.error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
                >
                  {streamState.error.message}
                </div>
              )}

              {streamState.order && (
                <div className="space-y-4">
                  <div className="genie-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-extrabold text-[#141414]">
                          {streamState.order.restaurant.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#525148]">
                          Order {streamState.order.orderId.slice(0, 8)}… · ETA{" "}
                          {streamState.order.etaMinutes} min · {streamState.order.delivery.city}
                        </p>
                      </div>
                      <span className="text-base font-extrabold text-[#141414]">
                        ₹{streamState.order.total}
                      </span>
                    </div>

                    <ul className="mt-3 space-y-1 border-t border-[#E5E4DA] pt-2.5 text-xs">
                      {streamState.order.items.map((item) => (
                        <li key={item.dishId} className="flex justify-between gap-2">
                          <span>
                            {item.name} × {item.quantity}
                          </span>
                          <span className="font-semibold">₹{item.subtotal}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Visual Progression Bar */}
                  {currentStatus === "CANCELLED" ? (
                    <div className="rounded-xl border-[1.5px] border-[#141414] bg-[#F9A83B]/25 p-3.5 text-xs font-bold text-[#141414]">
                      Order cancelled
                      {streamState.order.cancellationReason
                        ? ` — ${streamState.order.cancellationReason}`
                        : "."}
                    </div>
                  ) : (
                    <ol aria-label="Delivery progress" className="grid grid-cols-5 gap-1.5">
                      {DELIVERY_STEPS.map((step, idx) => {
                        const done = activeStepIdx >= idx;
                        return (
                          <li
                            key={step}
                            className={`rounded-lg border px-2 py-2 text-center ${
                              done
                                ? "border-[#141414] bg-[#1652F0] text-white"
                                : "border-[#E5E4DA] bg-white text-[#525148]"
                            }`}
                          >
                            <span className="genie-micro block text-[9px] leading-tight sm:text-[10px]">
                              {stepLabel(step)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  {/* Deduplicated Chronological Event Timeline */}
                  <div className="genie-card p-4">
                    <p className="genie-micro text-[#525148]">Timeline</p>
                    <ol
                      aria-label="Order timeline"
                      data-testid="order-timeline"
                      className="mt-2.5 space-y-2.5"
                    >
                      {streamState.timeline.map((ev) => (
                        <li
                          key={ev.eventId}
                          data-seq={ev.sequence}
                          className="flex items-start justify-between gap-3 border-b border-[#E5E4DA]/70 pb-2 text-xs last:border-b-0 last:pb-0"
                        >
                          <div className="flex items-center gap-2">
                            <span className="genie-micro rounded-md bg-[#EED8FF] px-2 py-0.5 text-[10px] text-[#141414]">
                              {String(ev.sequence).padStart(2, "0")}
                            </span>
                            <div>
                              <p className="font-bold text-[#141414]">{stepLabel(ev.status)}</p>
                              {ev.reason && (
                                <p className="text-[11px] text-[#525148]">{ev.reason}</p>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] text-[#525148]">
                            {formatCustomerTime(new Date(ev.timestamp))}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
