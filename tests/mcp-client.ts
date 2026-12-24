import { once } from "node:events";
import type { Server } from "node:http";
import type express from "express";
import { afterEach, vi } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
const clients: Client[] = [];
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
  vi.restoreAllMocks();
});
export async function listen(app: express.Express) {
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Missing test listener");
  return new URL("http://127.0.0.1:" + addr.port + "/mcp");
}
export async function connect(url: URL, token: string, mode: "auto" | "legacy") {
  const client = new Client(
    { name: "twiggy-tests", version: "1.0.0" },
    { versionNegotiation: { mode } },
  );
  clients.push(client);
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
    { timeout: 4000 },
  );
  return client;
}
