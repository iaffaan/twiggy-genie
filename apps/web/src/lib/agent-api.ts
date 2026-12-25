// Browser API client for Phase 8A conversations, cart sync, and incremental SSE chat streaming.
// All endpoints live on Express (apps/server) — never calls Gemini or /mcp from Next.js.
import {
  agentConversationDetailSchema,
  agentConversationSummarySchema,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type AgentStreamEvent,
} from "@twiggy/shared";
import { z } from "zod";
import { AccountError, call } from "./account";
import { consumeSseBuffer, normalizeCartSnapshot, type CartSnapshot } from "./agent-stream";

const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const listConversationsSchema = z.object({
  items: z.array(agentConversationSummarySchema),
});

let refreshInFlight: Promise<Response> | undefined;
async function withSessionRefresh<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof AccountError) || error.status !== 401) throw error;
    refreshInFlight ??= call("auth/refresh").finally(() => {
      refreshInFlight = undefined;
    });
    await refreshInFlight;
    return run();
  }
}

export async function listConversations(limit = 30): Promise<AgentConversationSummary[]> {
  return withSessionRefresh(async () => {
    const res = await call(`agent/conversations?limit=${encodeURIComponent(String(limit))}`, "GET");
    return listConversationsSchema.parse(await res.json()).items;
  });
}

export async function createConversation(title?: string): Promise<AgentConversationDetail> {
  return withSessionRefresh(async () => {
    const res = await call(
      "agent/conversations",
      "POST",
      title?.trim() ? { title: title.trim().slice(0, 120) } : {},
    );
    return agentConversationDetailSchema.parse(await res.json());
  });
}

export async function getConversation(conversationId: string): Promise<AgentConversationDetail> {
  return withSessionRefresh(async () => {
    const res = await call(`agent/conversations/${encodeURIComponent(conversationId)}`, "GET");
    return agentConversationDetailSchema.parse(await res.json());
  });
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await withSessionRefresh(async () => {
    await call(`agent/conversations/${encodeURIComponent(conversationId)}`, "DELETE");
  });
}

export async function fetchCart(): Promise<CartSnapshot | null> {
  return withSessionRefresh(async () => {
    const res = await call("cart", "GET");
    return normalizeCartSnapshot(await res.json());
  });
}

export async function updateCartItemQuantity(
  dishId: string,
  quantity: number,
  expectedVersion: number,
): Promise<CartSnapshot | null> {
  return withSessionRefresh(async () => {
    const res = await call(`cart/items/${encodeURIComponent(dishId)}`, "PATCH", {
      quantity,
      expectedVersion,
    });
    return normalizeCartSnapshot(await res.json());
  });
}

export async function removeCartItem(
  dishId: string,
  expectedVersion: number,
): Promise<CartSnapshot | null> {
  return withSessionRefresh(async () => {
    const res = await call(
      `cart/items/${encodeURIComponent(dishId)}?expectedVersion=${encodeURIComponent(String(expectedVersion))}`,
      "DELETE",
    );
    return normalizeCartSnapshot(await res.json());
  });
}

export async function clearCart(expectedVersion: number): Promise<CartSnapshot | null> {
  return withSessionRefresh(async () => {
    const res = await call(
      `cart?expectedVersion=${encodeURIComponent(String(expectedVersion))}`,
      "DELETE",
    );
    return normalizeCartSnapshot(await res.json());
  });
}

export type StreamChatOptions = {
  conversationId?: string;
  message: string;
  signal: AbortSignal;
  onEvent: (event: AgentStreamEvent) => void;
};

// Incremental SSE reader. NEVER auto-retries a turn or mutation after disconnect or error.
export async function streamChat({
  conversationId,
  message,
  signal,
  onEvent,
}: StreamChatOptions): Promise<{ sawDone: boolean; sawError: boolean }> {
  let response: Response;
  try {
    response = await fetch(new URL("/api/agent/chat/stream", apiBase), {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        ...(conversationId ? { conversationId } : {}),
        message,
      }),
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new AccountError(
      "Connection interrupted before reaching Twiggy. No automatic retry was sent.",
      0,
    );
  }

  if (!response.ok) {
    let msg = "Assistant request failed. No automatic retry was sent.";
    try {
      const json = (await response.json()) as { error?: { message?: unknown } };
      if (typeof json?.error?.message === "string") msg = json.error.message;
    } catch {
      // Keep safe default message.
    }
    throw new AccountError(msg, response.status);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream") || !response.body) {
    throw new AccountError("Server did not return an event stream.", 502);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let rollingBuffer = "";
  let sawDone = false;
  let sawError = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      const parsed = consumeSseBuffer(rollingBuffer, chunk);
      rollingBuffer = parsed.rest;
      for (const event of parsed.events) {
        if (event.type === "done") sawDone = true;
        if (event.type === "error") sawError = true;
        onEvent(event);
      }
    }
    const tail = decoder.decode();
    if (tail || rollingBuffer) {
      const parsed = consumeSseBuffer(rollingBuffer, tail + "\n\n");
      for (const event of parsed.events) {
        if (event.type === "done") sawDone = true;
        if (event.type === "error") sawError = true;
        onEvent(event);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return { sawDone, sawError };
}
