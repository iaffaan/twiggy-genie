import { randomBytes, randomUUID } from "node:crypto";
import { database, type Prisma } from "@twiggy/database";
import type { Identity } from "@twiggy/shared";
import { digest, eligible } from "./tokens.js";

export const MCP_AUDIENCE = "mcp:twiggy";
export const MCP_DEFAULT_SCOPE = ["mcp:tools"] as const;
export const DEFAULT_DELEGATION_TTL_SECONDS = 300;
export const MIN_DELEGATION_TTL_SECONDS = 30;
export const MAX_DELEGATION_TTL_SECONDS = 600;
export const delegationPrefix = "tg_del_";
export const delegationPattern = /^tg_del_[\w-]{43}$/;

type Tx = Prisma.TransactionClient;
const txOptions = { timeout: 30000, maxWait: 12000 };

export class DelegationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DelegationError";
  }
}

export type IssuedDelegation = Readonly<{
  id: string;
  token: string;
  audience: string;
  scope: readonly string[];
  expiresAt: Date;
}>;

export type ResolvedDelegation = Readonly<{
  id: string;
  kind: "registered";
  audience: string;
  scope: readonly string[];
  delegationId: string;
}>;

export type DelegationRecord = {
  id: string;
  userId: string;
  digest: string;
  audience: string;
  scope: string[];
  expiresAt: Date;
  revokedAt: Date | null;
};

export interface DelegationStore {
  issue(
    user: Identity,
    options?: { audience?: string; scope?: readonly string[]; ttlSeconds?: number },
  ): Promise<IssuedDelegation>;
  resolve(hash: string, expectedAudience?: string): Promise<ResolvedDelegation | null>;
  revoke(hash: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<number>;
}

export function newDelegationToken() {
  return delegationPrefix + randomBytes(32).toString("base64url");
}

export function delegationDigest(token: string) {
  return digest(token);
}

export function usableDelegation(
  record: { revokedAt: Date | null; expiresAt: Date; audience: string; scope: readonly string[] },
  expectedAudience = MCP_AUDIENCE,
  requiredScope = "mcp:tools",
  now = Date.now(),
) {
  return (
    !record.revokedAt &&
    record.expiresAt.getTime() > now &&
    record.audience === expectedAudience &&
    record.scope.includes(requiredScope)
  );
}

export function clampDelegationTtl(ttlSeconds?: number) {
  const value = ttlSeconds ?? DEFAULT_DELEGATION_TTL_SECONDS;
  if (
    !Number.isInteger(value) ||
    value < MIN_DELEGATION_TTL_SECONDS ||
    value > MAX_DELEGATION_TTL_SECONDS
  ) {
    throw new DelegationError(
      400,
      "INVALID_DELEGATION_TTL",
      "Delegation lifetime must be between 30 and 600 seconds.",
    );
  }
  return value;
}

async function setOwner(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT set_config('twiggy.owner',${userId},true)`;
}

async function setDelegationDigest(tx: Tx, hash: string) {
  await tx.$queryRaw`SELECT set_config('twiggy.delegation_digest',${hash},true)`;
}

export const delegationStore: DelegationStore = {
  async issue(user, options = {}) {
    if (user.kind !== "registered") {
      throw new DelegationError(
        403,
        "DELEGATION_FORBIDDEN",
        "Only registered users can issue MCP delegation credentials.",
      );
    }
    const audience = options.audience ?? MCP_AUDIENCE;
    if (audience !== MCP_AUDIENCE) {
      throw new DelegationError(400, "INVALID_DELEGATION_AUDIENCE", "Unsupported MCP audience.");
    }
    const scope = options.scope ? [...options.scope] : [...MCP_DEFAULT_SCOPE];
    if (scope.length === 0 || scope.some((item) => item !== "mcp:tools")) {
      throw new DelegationError(400, "INVALID_DELEGATION_SCOPE", "Unsupported delegation scope.");
    }
    const ttlSeconds = clampDelegationTtl(options.ttlSeconds);
    const id = randomUUID();
    const token = newDelegationToken();
    const hash = delegationDigest(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    await database().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('twiggy.owner',${user.id},true), set_config('twiggy.delegation_digest',${hash},true)`;
      const owner = await tx.user.findUnique({ where: { id: user.id } });
      if (!owner || owner.kind !== "registered" || !eligible(owner)) {
        throw new DelegationError(401, "UNAUTHORIZED", "Registered identity is unavailable.");
      }
      await tx.mcpDelegation.create({
        data: {
          id,
          userId: user.id,
          digest: hash,
          audience,
          scope,
          createdAt: now,
          expiresAt,
        },
      });
    }, txOptions);
    return Object.freeze({ id, token, audience, scope: Object.freeze(scope), expiresAt });
  },

  async resolve(hash, expectedAudience = MCP_AUDIENCE) {
    if (!/^[0-9a-f]{64}$/.test(hash)) return null;
    return database().$transaction(async (tx) => {
      await setDelegationDigest(tx, hash);
      const row = await tx.mcpDelegation.findUnique({ where: { digest: hash } });
      if (!row || !usableDelegation(row, expectedAudience)) return null;
      await setOwner(tx, row.userId);
      const user = await tx.user.findUnique({ where: { id: row.userId } });
      if (!user || user.kind !== "registered" || !eligible(user)) return null;
      return Object.freeze({
        id: user.id,
        kind: "registered" as const,
        audience: row.audience,
        scope: Object.freeze([...row.scope]),
        delegationId: row.id,
      });
    }, txOptions);
  },

  async revoke(hash) {
    if (!/^[0-9a-f]{64}$/.test(hash)) return;
    await database().$transaction(async (tx) => {
      await setDelegationDigest(tx, hash);
      await tx.mcpDelegation.updateMany({
        where: { digest: hash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }, txOptions);
  },

  async revokeAllForUser(userId) {
    return database().$transaction(async (tx) => {
      await setOwner(tx, userId);
      const result = await tx.mcpDelegation.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return result.count;
    }, txOptions);
  },
};
