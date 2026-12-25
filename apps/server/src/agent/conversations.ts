import { randomUUID } from "node:crypto";
import { database, type Prisma } from "@twiggy/database";
import {
  agentConversationContextSchema,
  agentConversationDetailSchema,
  agentConversationSummarySchema,
  MAX_CONVERSATION_MESSAGES,
  type AgentConversationContext,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type AgentMessageRole,
  type AgentPersistenceMode,
  type Identity,
} from "@twiggy/shared";

type Tx = Prisma.TransactionClient;
const txOptions = { timeout: 30000, maxWait: 12000 };
const MAX_CONVERSATIONS_PER_USER = 30;

export type StoredMessage = Readonly<{
  id: string;
  role: AgentMessageRole;
  content: string;
  sequence: number;
  createdAt: Date;
}>;

export type StoredConversation = Readonly<{
  id: string;
  userId: string;
  title: string | null;
  context: AgentConversationContext;
  messages: readonly StoredMessage[];
  createdAt: Date;
  updatedAt: Date;
  persistence: AgentPersistenceMode;
}>;

export interface ConversationStore {
  create(user: Identity, title?: string): Promise<StoredConversation>;
  list(user: Identity, limit?: number): Promise<readonly AgentConversationSummary[]>;
  get(user: Identity, conversationId: string): Promise<StoredConversation | null>;
  appendMessage(
    user: Identity,
    conversationId: string,
    role: AgentMessageRole,
    content: string,
    metadata?: Record<string, unknown>,
  ): Promise<StoredMessage>;
  updateContext(
    user: Identity,
    conversationId: string,
    context: AgentConversationContext,
    title?: string,
  ): Promise<void>;
  saveTurn?(
    user: Identity,
    conversationId: string,
    input: {
      userMessage: string;
      assistantMessage: string;
      assistantMetadata?: Record<string, unknown>;
      context: AgentConversationContext;
      title?: string;
    },
  ): Promise<void>;
  delete(user: Identity, conversationId: string): Promise<boolean>;
}

export class ConversationStorageError extends Error {
  constructor(
    public readonly code = "CONVERSATION_STORAGE_UNAVAILABLE",
    message = "Conversation storage is unavailable.",
  ) {
    super(message);
    this.name = "ConversationStorageError";
  }
}

export function toConversationDetail(conv: StoredConversation): AgentConversationDetail {
  const pendingCheckout = conv.context.pendingCheckout
    ? {
        cartVersion: conv.context.pendingCheckout.cartVersion,
        restaurantId: conv.context.pendingCheckout.restaurantId,
        restaurantName: conv.context.pendingCheckout.restaurantName,
        items: conv.context.pendingCheckout.items,
        subtotal: conv.context.pendingCheckout.subtotal,
        deliveryFee: conv.context.pendingCheckout.deliveryFee,
        total: conv.context.pendingCheckout.total,
        etaMinutes: conv.context.pendingCheckout.etaMinutes,
        requiresHighValueApproval: conv.context.pendingCheckout.requiresHighValueApproval,
        expiresAt: conv.context.pendingCheckout.expiresAt,
        warnings: conv.context.pendingCheckout.warnings,
        status: conv.context.pendingCheckout.status,
      }
    : null;
  return agentConversationDetailSchema.parse({
    id: conv.id,
    title: conv.title,
    messages: conv.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      sequence: m.sequence,
      createdAt: m.createdAt.toISOString(),
    })),
    pendingCheckout,
    pendingCancellation: conv.context.pendingCancellation,
    recommendations: conv.context.lastRecommendations,
    lastOrderId: conv.context.lastOrderId ?? null,
    createdAt: conv.createdAt.toISOString(),
    updatedAt: conv.updatedAt.toISOString(),
    persistence: conv.persistence,
  });
}

function emptyContext(): AgentConversationContext {
  return agentConversationContextSchema.parse({});
}

function sanitizeTitle(title?: string): string | null {
  if (!title) return null;
  const trimmed = title.trim().slice(0, 120);
  return trimmed || null;
}

export function createMemoryConversationStore(
  persistence: AgentPersistenceMode = "memory_fallback",
): ConversationStore {
  const rows = new Map<
    string,
    {
      id: string;
      userId: string;
      title: string | null;
      context: AgentConversationContext;
      messages: StoredMessage[];
      createdAt: Date;
      updatedAt: Date;
    }
  >();

  function pruneForUser(userId: string) {
    const owned = [...rows.values()]
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    for (const old of owned.slice(MAX_CONVERSATIONS_PER_USER)) {
      rows.delete(old.id);
    }
  }

  return {
    async create(user, title) {
      const now = new Date();
      const id = randomUUID();
      const rec = {
        id,
        userId: user.id,
        title: sanitizeTitle(title),
        context: emptyContext(),
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      rows.set(id, rec);
      pruneForUser(user.id);
      return { ...rec, messages: [], persistence };
    },
    async list(user, limit = 20) {
      return [...rows.values()]
        .filter((r) => r.userId === user.id)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, Math.min(Math.max(1, limit), 50))
        .map((r) =>
          agentConversationSummarySchema.parse({
            id: r.id,
            title: r.title,
            messageCount: r.messages.length,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
            persistence,
          }),
        );
    },
    async get(user, conversationId) {
      const rec = rows.get(conversationId);
      if (!rec || rec.userId !== user.id) return null;
      return { ...rec, messages: [...rec.messages], persistence };
    },
    async appendMessage(user, conversationId, role, content) {
      const rec = rows.get(conversationId);
      if (!rec || rec.userId !== user.id) throw new Error("CONVERSATION_NOT_FOUND");
      const trimmed = content.trim().slice(0, 8000);
      if (!trimmed) throw new Error("INVALID_MESSAGE");
      const nextSeq = (rec.messages[rec.messages.length - 1]?.sequence ?? 0) + 1;
      const msg: StoredMessage = {
        id: randomUUID(),
        role,
        content: trimmed,
        sequence: nextSeq,
        createdAt: new Date(),
      };
      rec.messages.push(msg);
      if (rec.messages.length > MAX_CONVERSATION_MESSAGES) {
        rec.messages.splice(0, rec.messages.length - MAX_CONVERSATION_MESSAGES);
      }
      rec.updatedAt = msg.createdAt;
      return msg;
    },
    async updateContext(user, conversationId, context, title) {
      const rec = rows.get(conversationId);
      if (!rec || rec.userId !== user.id) throw new Error("CONVERSATION_NOT_FOUND");
      rec.context = agentConversationContextSchema.parse(context);
      if (title !== undefined && !rec.title) rec.title = sanitizeTitle(title);
      rec.updatedAt = new Date();
    },
    async saveTurn(user, conversationId, input) {
      const rec = rows.get(conversationId);
      if (!rec || rec.userId !== user.id) throw new Error("CONVERSATION_NOT_FOUND");
      const now = new Date();
      let nextSeq = (rec.messages[rec.messages.length - 1]?.sequence ?? 0) + 1;
      for (const [role, content] of [
        ["user", input.userMessage],
        ["assistant", input.assistantMessage],
      ] as const) {
        const trimmed = content.trim().slice(0, 8000);
        if (!trimmed) continue;
        rec.messages.push({
          id: randomUUID(),
          role,
          content: trimmed,
          sequence: nextSeq++,
          createdAt: now,
        });
      }
      if (rec.messages.length > MAX_CONVERSATION_MESSAGES) {
        rec.messages.splice(0, rec.messages.length - MAX_CONVERSATION_MESSAGES);
      }
      rec.context = agentConversationContextSchema.parse(input.context);
      if (input.title !== undefined && !rec.title) rec.title = sanitizeTitle(input.title);
      rec.updatedAt = now;
    },
    async delete(user, conversationId) {
      const rec = rows.get(conversationId);
      if (!rec || rec.userId !== user.id) return false;
      rows.delete(conversationId);
      return true;
    },
  };
}

function isMissingTableError(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error.code === "P2021" || error.code === "42P01"),
  );
}

async function setOwner(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT set_config('twiggy.owner',${userId},true)`;
}

export function createHybridConversationStore(
  fallback: ConversationStore = createMemoryConversationStore("memory_fallback"),
  options: { allowMemoryFallback?: boolean } = {},
): ConversationStore {
  const allowFallback = () => options.allowMemoryFallback ?? process.env.NODE_ENV !== "production";
  function handleMissingTable(error: unknown): boolean {
    if (!isMissingTableError(error)) return false;
    if (!allowFallback()) {
      throw new ConversationStorageError(
        "CONVERSATION_STORAGE_UNAVAILABLE",
        "Durable PostgreSQL conversation storage is not available in production.",
      );
    }
    return true;
  }
  return {
    async create(user, title) {
      const id = randomUUID();
      const now = new Date();
      const cleanTitle = sanitizeTitle(title);
      try {
        const row = await database().$transaction(async (tx) => {
          await setOwner(tx, user.id);
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id},3))`;
          return tx.agentConversation.create({
            data: { id, userId: user.id, title: cleanTitle, context: {}, createdAt: now },
          });
        }, txOptions);
        return {
          id: row.id,
          userId: row.userId,
          title: row.title,
          context: emptyContext(),
          messages: [],
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          persistence: "postgres",
        };
      } catch (error) {
        if (handleMissingTable(error)) return fallback.create(user, title);
        throw error;
      }
    },
    async list(user, limit = 20) {
      try {
        return await database().$transaction(async (tx) => {
          await setOwner(tx, user.id);
          const rows = await tx.agentConversation.findMany({
            where: { userId: user.id },
            orderBy: { updatedAt: "desc" },
            take: Math.min(Math.max(1, limit), 50),
            include: { _count: { select: { messages: true } } },
          });
          return rows.map((r) =>
            agentConversationSummarySchema.parse({
              id: r.id,
              title: r.title,
              messageCount: r._count.messages,
              createdAt: r.createdAt.toISOString(),
              updatedAt: r.updatedAt.toISOString(),
              persistence: "postgres",
            }),
          );
        }, txOptions);
      } catch (error) {
        if (handleMissingTable(error)) return fallback.list(user, limit);
        throw error;
      }
    },
    async get(user, conversationId) {
      try {
        return await database().$transaction(async (tx) => {
          await setOwner(tx, user.id);
          const row = await tx.agentConversation.findFirst({
            where: { id: conversationId, userId: user.id },
            include: {
              messages: { orderBy: { sequence: "desc" }, take: MAX_CONVERSATION_MESSAGES },
            },
          });
          if (!row) return null;
          const parsedCtx = agentConversationContextSchema.safeParse(row.context);
          return {
            id: row.id,
            userId: row.userId,
            title: row.title,
            context: parsedCtx.success ? parsedCtx.data : emptyContext(),
            messages: [...row.messages].reverse().map((m) => ({
              id: m.id,
              role: m.role === "assistant" ? "assistant" : "user",
              content: m.content,
              sequence: m.sequence,
              createdAt: m.createdAt,
            })),
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            persistence: "postgres",
          };
        }, txOptions);
      } catch (error) {
        if (handleMissingTable(error)) return fallback.get(user, conversationId);
        throw error;
      }
    },
    async appendMessage(user, conversationId, role, content, metadata) {
      try {
        return await database().$transaction(async (tx) => {
          await setOwner(tx, user.id);
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id},3))`;
          const conv = await tx.agentConversation.findFirst({
            where: { id: conversationId, userId: user.id },
          });
          if (!conv) throw new Error("CONVERSATION_NOT_FOUND");
          const last = await tx.agentMessage.findFirst({
            where: { conversationId },
            orderBy: { sequence: "desc" },
          });
          const seq = (last?.sequence ?? 0) + 1;
          const trimmed = content.trim().slice(0, 8000);
          const created = await tx.agentMessage.create({
            data: {
              id: randomUUID(),
              conversationId,
              userId: user.id,
              role,
              content: trimmed,
              sequence: seq,
              ...(metadata ? { metadata: metadata as Prisma.InputJsonValue } : {}),
            },
          });
          await tx.agentConversation.update({
            where: { id: conversationId },
            data: { updatedAt: created.createdAt },
          });
          return {
            id: created.id,
            role,
            content: created.content,
            sequence: created.sequence,
            createdAt: created.createdAt,
          };
        }, txOptions);
      } catch (error) {
        if (handleMissingTable(error))
          return fallback.appendMessage(user, conversationId, role, content, metadata);
        throw error;
      }
    },
    async updateContext(user, conversationId, context, title) {
      const validated = agentConversationContextSchema.parse(context);
      try {
        await database().$transaction(async (tx) => {
          await setOwner(tx, user.id);
          const conv = await tx.agentConversation.findFirst({
            where: { id: conversationId, userId: user.id },
          });
          if (!conv) throw new Error("CONVERSATION_NOT_FOUND");
          await tx.agentConversation.update({
            where: { id: conversationId },
            data: {
              context: validated as Prisma.InputJsonValue,
              ...(title !== undefined && !conv.title ? { title: sanitizeTitle(title) } : {}),
            },
          });
        }, txOptions);
      } catch (error) {
        if (handleMissingTable(error))
          return fallback.updateContext(user, conversationId, context, title);
        throw error;
      }
    },
    async saveTurn(user, conversationId, input) {
      const validated = agentConversationContextSchema.parse(input.context);
      const userTrimmed = input.userMessage.trim().slice(0, 8000);
      const assistantTrimmed = input.assistantMessage.trim().slice(0, 8000);
      const now = new Date();
      try {
        await database().$transaction(async (tx) => {
          // Use $executeRaw because pg_advisory_xact_lock returns PostgreSQL `void`.
          await tx.$executeRaw`SELECT set_config('twiggy.owner',${user.id},true), pg_advisory_xact_lock(hashtextextended(${user.id},3))`;
          const conv = await tx.agentConversation.findFirst({
            where: { id: conversationId, userId: user.id },
            include: {
              messages: { orderBy: { sequence: "desc" }, take: 1, select: { sequence: true } },
            },
          });
          if (!conv) throw new Error("CONVERSATION_NOT_FOUND");
          let nextSeq = (conv.messages[0]?.sequence ?? 0) + 1;
          const rowsToInsert: Prisma.AgentMessageCreateManyInput[] = [];
          if (userTrimmed) {
            rowsToInsert.push({
              id: randomUUID(),
              conversationId,
              userId: user.id,
              role: "user",
              content: userTrimmed,
              sequence: nextSeq++,
              createdAt: now,
            });
          }
          if (assistantTrimmed) {
            rowsToInsert.push({
              id: randomUUID(),
              conversationId,
              userId: user.id,
              role: "assistant",
              content: assistantTrimmed,
              sequence: nextSeq,
              createdAt: now,
              ...(input.assistantMetadata
                ? { metadata: input.assistantMetadata as Prisma.InputJsonValue }
                : {}),
            });
          }
          if (rowsToInsert.length > 0) {
            await tx.agentMessage.createMany({ data: rowsToInsert });
          }
          await tx.agentConversation.update({
            where: { id: conversationId },
            data: {
              context: validated as Prisma.InputJsonValue,
              updatedAt: now,
              ...(input.title !== undefined && !conv.title
                ? { title: sanitizeTitle(input.title) }
                : {}),
            },
          });
        }, txOptions);
      } catch (error) {
        if (handleMissingTable(error)) return fallback.saveTurn!(user, conversationId, input);
        throw error;
      }
    },
    async delete(user, conversationId) {
      try {
        return await database().$transaction(async (tx) => {
          await setOwner(tx, user.id);
          const result = await tx.agentConversation.deleteMany({
            where: { id: conversationId, userId: user.id },
          });
          return result.count > 0;
        }, txOptions);
      } catch (error) {
        if (handleMissingTable(error)) return fallback.delete(user, conversationId);
        throw error;
      }
    },
  };
}

// Server-only in-memory capability vault for raw preview confirmationId values.
// NEVER stored in PostgreSQL plaintext, NEVER returned to Gemini, logs, or browsers.
export class ConfirmationVault {
  private readonly entries = new Map<string, { confirmationId: string; expiresAtMs: number }>();

  private key(userId: string, conversationId: string, digest: string) {
    return `${userId}:${conversationId}:${digest}`;
  }

  private prune() {
    const now = Date.now();
    for (const [k, v] of this.entries) {
      if (v.expiresAtMs <= now) this.entries.delete(k);
    }
  }

  put(
    userId: string,
    conversationId: string,
    digest: string,
    confirmationId: string,
    expiresAtIso: string,
  ) {
    this.prune();
    const expiresAtMs = new Date(expiresAtIso).getTime();
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) return;
    this.entries.set(this.key(userId, conversationId, digest), { confirmationId, expiresAtMs });
  }

  get(userId: string, conversationId: string, digest: string): string | null {
    this.prune();
    const entry = this.entries.get(this.key(userId, conversationId, digest));
    if (!entry || entry.expiresAtMs <= Date.now()) return null;
    return entry.confirmationId;
  }

  delete(userId: string, conversationId: string, digest: string) {
    this.entries.delete(this.key(userId, conversationId, digest));
  }

  deleteConversation(userId: string, conversationId: string) {
    const prefix = `${userId}:${conversationId}:`;
    for (const k of [...this.entries.keys()]) {
      if (k.startsWith(prefix)) this.entries.delete(k);
    }
  }
}

export const defaultConversationStore = createHybridConversationStore();
export const defaultConfirmationVault = new ConfirmationVault();
