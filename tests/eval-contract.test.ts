import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Identity, Profile } from "@twiggy/shared";
import { createApp } from "../apps/server/src/app.js";
import { parseEnv } from "../apps/server/src/config/env.js";
import { centres, digest, usable } from "../apps/server/src/auth/tokens.js";
import type { Services } from "../apps/server/src/auth/routes.js";
import { plannedTools } from "../apps/server/src/mcp/server.js";

const EXPECTED_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

function parseMcpBody(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed) as Record<string, unknown>;
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .filter(Boolean);
  return JSON.parse(dataLines[dataLines.length - 1] ?? "{}") as Record<string, unknown>;
}

describe("Required Contract · POST /api/eval/token -> POST /mcp end-to-end", () => {
  it("mints an isolated bearer with city-center coords, lists all 8 MCP tools, enforces profile filters, and blocks unconfirmed place_order", async () => {
    const profiles = new Map<string, Profile>();
    const tokens = new Map<string, { id: string; expiresAt: Date; revokedAt: Date | null }>();

    const services: Services = {
      auth: {
        signup: async () => "confirm",
        login: async () => null,
        verify: async () => null,
        refresh: async () => null,
        logout: async () => false,
      },
      repo: {
        issue: async (input, hash, expiresAt) => {
          const id = randomUUID();
          const [lat, lng] = centres[input.city];
          tokens.set(hash, { id, expiresAt, revokedAt: null });
          profiles.set(id, {
            id,
            kind: "evaluation",
            displayName: null,
            city: input.city,
            diet: input.diet,
            allergens: input.allergens,
            budget: input.budget,
            complete: true,
            address: { label: null, text: null, city: input.city, lat, lng, simulated: true },
          });
        },
        registered: async () => null,
        evaluation: async (hash): Promise<Identity | null> => {
          const row = tokens.get(hash);
          return row && usable(row) ? { id: row.id, kind: "evaluation" } : null;
        },
        revoke: async (hash) => {
          const row = tokens.get(hash);
          if (row) row.revokedAt = new Date();
        },
        profile: async (who) => profiles.get(who.id) ?? null,
      },
    };

    const app = createApp(
      parseEnv({}),
      async () => true,
      services,
      async (profile, kind) => {
        if (kind !== "discovery") throw new Error("unexpected resource");
        return {
          items: [
            {
              id: "R085",
              name: "Sweet Corner 85",
              city: profile.city!,
              cuisine: "South Indian",
              isOpen: true,
              openHours: "09:00-23:00",
              rating: 4.5,
              distanceKm: 1.2,
              travelMinutes: 4,
              etaMinutes: 20,
              deliveryFee: 0,
              cheapestPrice: 272,
              cheapestTotal: 272,
              matchingDishes: 1,
              orderable: true,
              representative: {
                id: "D2114",
                name: "Mysore Masala Dosa",
                price: 272,
                estimatedTotal: 272,
                etaMinutes: 20,
                vegType: "veg",
                jainFriendly: false,
                spiceLevel: 4,
                allergens: [],
                rating: 4.5,
              },
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false },
        };
      },
    );

    const server: Server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("bind failed");
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Mint evaluation token via exact required contract.
      const mint = await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 300 })
        .expect(200);
      expect(mint.headers["cache-control"]).toBe("no-store");
      expect(Object.keys(mint.body)).toEqual(["token"]);
      const token = String(mint.body.token);
      expect(token.startsWith("tg_eval_")).toBe(true);

      // Verify auto-populated city-center coordinates match @twiggy/shared cityCentres.
      const created = profiles.get(tokens.get(digest(token))!.id)!;
      expect(created.city).toBe("Bengaluru");
      expect(created.diet).toBe("veg");
      expect(created.allergens).toEqual(["peanut"]);
      expect(created.budget).toBe(300);
      expect([created.address?.lat, created.address?.lng]).toEqual(centres.Bengaluru);

      const mcpCall = async (id: number, method: string, params: Record<string, unknown> = {}) => {
        const res = await fetch(`${base}/mcp`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            "MCP-Protocol-Version": "2025-06-18",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
        });
        expect(res.status).toBe(200);
        return parseMcpBody(await res.text());
      };

      // 2. Initialize & list all 8 required MCP tools.
      await mcpCall(1, "initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "eval-contract-test", version: "1.0.0" },
      });
      const list = await mcpCall(2, "tools/list");
      const toolNames = ((list.result as { tools?: Array<{ name: string }> })?.tools ?? []).map(
        (t) => t.name,
      );
      expect(toolNames.sort()).toEqual([...EXPECTED_TOOLS].sort());
      expect([...plannedTools].sort()).toEqual([...EXPECTED_TOOLS].sort());

      // 3. Call search_restaurants through MCP with the eval bearer.
      const search = await mcpCall(3, "tools/call", {
        name: "search_restaurants",
        arguments: { maxTotal: 300 },
      });
      const searchResult = search.result as {
        isError?: boolean;
        structuredContent?: { items?: Array<{ id: string }>; applied?: { categories: string[] } };
      };
      expect(searchResult.isError).not.toBe(true);
      expect(searchResult.structuredContent?.items?.[0]?.id).toBe("R085");
      expect(searchResult.structuredContent?.applied?.categories).toEqual(["veg"]);

      // 4. Unconfirmed / forged place_order MUST be rejected before creating an order.
      const place = await mcpCall(4, "tools/call", {
        name: "place_order",
        arguments: { confirmationId: "tg_conf_fake_unconfirmed" },
      });
      const placeResult = place.result as { isError?: boolean };
      expect(placeResult.isError).toBe(true);

      // 5. Revoke token cleanly and confirm MCP immediately denies reuse.
      await request(app)
        .post("/api/auth/logout")
        .set("Authorization", `Bearer ${token}`)
        .expect(204);
      const denied = await fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 5, method: "tools/list" }),
      });
      expect(denied.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
