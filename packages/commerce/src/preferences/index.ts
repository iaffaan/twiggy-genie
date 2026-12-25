import { createHash, randomUUID } from "node:crypto";
import { database, type Prisma } from "@twiggy/database";
import {
  PREFERENCE_RESET_OPERATION,
  preferenceMemoryResetResponseSchema,
  preferenceMemoryResponseSchema,
  type Identity,
  type PreferenceMemoryResetResponse,
  type PreferenceMemoryResponse,
} from "@twiggy/shared";

const MAX_ORDERS_SCANNED = 50;
const RESET_RETENTION_MS = 10 * 365 * 24 * 60 * 60 * 1000;
const txOptions = { timeout: 30000, maxWait: 12000 };

export type HistoricalOrderSignal = Readonly<{
  status: string;
  placedAt: Date;
  total: number;
  restaurantId: string;
  restaurantName: string;
  cuisine: string | null;
  items: ReadonlyArray<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    spiceLevel: number | null;
  }>;
}>;

export type PreferenceMemoryService = Readonly<{
  get(user: Identity): Promise<PreferenceMemoryResponse>;
  reset(user: Identity): Promise<PreferenceMemoryResetResponse>;
}>;

function emptyMemory(lastResetAt: Date | null): PreferenceMemoryResponse {
  return preferenceMemoryResponseSchema.parse({
    hasMemory: false,
    basedOnOrders: 0,
    lastResetAt: lastResetAt ? lastResetAt.toISOString() : null,
    safetyPrecedence: "hard_constraints_always_override",
    favoriteCuisines: [],
    preferredSpiceLevel: null,
    spiceSampleCount: 0,
    frequentRestaurants: [],
    frequentDishes: [],
    typicalBudget: null,
  });
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/**
 * Pure derivation of owner-scoped soft taste memory from non-cancelled historical orders
 * placed strictly after `lastResetAt`. Never includes PII, addresses, or payment metadata.
 */
export function derivePreferenceMemory(
  orders: readonly HistoricalOrderSignal[],
  lastResetAt: Date | null,
): PreferenceMemoryResponse {
  const resetMs = lastResetAt?.getTime() ?? null;
  const eligible = orders.filter(
    (o) => o.status !== "CANCELLED" && (resetMs === null || o.placedAt.getTime() > resetMs),
  );
  if (eligible.length === 0) return emptyMemory(lastResetAt);

  const cuisines = new Map<string, number>();
  const restaurants = new Map<
    string,
    { id: string; name: string; cuisine: string; orderCount: number; lastOrderedAt: Date }
  >();
  const dishes = new Map<
    string,
    {
      id: string;
      name: string;
      restaurantId: string;
      restaurantName: string;
      orderCount: number;
      unitPrice: number;
    }
  >();
  const totals: number[] = [];
  let spiceSum = 0;
  let spiceCount = 0;

  for (const order of eligible) {
    totals.push(order.total);
    const cuisineLabel = order.cuisine?.trim() || null;
    if (cuisineLabel) {
      cuisines.set(cuisineLabel, (cuisines.get(cuisineLabel) ?? 0) + 1);
    }
    const existingRest = restaurants.get(order.restaurantId);
    if (existingRest) {
      existingRest.orderCount += 1;
      if (order.placedAt > existingRest.lastOrderedAt) {
        existingRest.lastOrderedAt = order.placedAt;
      }
    } else if (cuisineLabel) {
      restaurants.set(order.restaurantId, {
        id: order.restaurantId,
        name: order.restaurantName,
        cuisine: cuisineLabel,
        orderCount: 1,
        lastOrderedAt: order.placedAt,
      });
    }

    for (const item of order.items) {
      const existingDish = dishes.get(item.dishId);
      if (existingDish) {
        existingDish.orderCount += item.quantity;
        existingDish.unitPrice = item.unitPrice;
      } else {
        dishes.set(item.dishId, {
          id: item.dishId,
          name: item.name,
          restaurantId: order.restaurantId,
          restaurantName: order.restaurantName,
          orderCount: item.quantity,
          unitPrice: item.unitPrice,
        });
      }
      if (typeof item.spiceLevel === "number" && Number.isFinite(item.spiceLevel)) {
        spiceSum += item.spiceLevel * item.quantity;
        spiceCount += item.quantity;
      }
    }
  }

  const favoriteCuisines = [...cuisines.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([cuisine, orderCount]) => ({ cuisine, orderCount }));

  const frequentRestaurants = [...restaurants.values()]
    .sort(
      (a, b) =>
        b.orderCount - a.orderCount ||
        b.lastOrderedAt.getTime() - a.lastOrderedAt.getTime() ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      name: r.name,
      cuisine: r.cuisine,
      orderCount: r.orderCount,
      lastOrderedAt: r.lastOrderedAt.toISOString(),
    }));

  const frequentDishes = [...dishes.values()]
    .sort((a, b) => b.orderCount - a.orderCount || a.id.localeCompare(b.id))
    .slice(0, 5);

  const sumTotal = totals.reduce((acc, v) => acc + v, 0);
  const typicalBudget = {
    medianTotal: median(totals),
    averageTotal: Math.round(sumTotal / totals.length),
    minTotal: Math.min(...totals),
    maxTotal: Math.max(...totals),
    sampleOrders: totals.length,
  };

  return preferenceMemoryResponseSchema.parse({
    hasMemory: true,
    basedOnOrders: eligible.length,
    lastResetAt: lastResetAt ? lastResetAt.toISOString() : null,
    safetyPrecedence: "hard_constraints_always_override",
    favoriteCuisines,
    preferredSpiceLevel:
      spiceCount > 0 ? Math.max(0, Math.min(5, Math.round(spiceSum / spiceCount))) : null,
    spiceSampleCount: spiceCount,
    frequentRestaurants,
    frequentDishes,
    typicalBudget,
  });
}

/**
 * Gently reorders ALREADY hard-constraint-filtered candidate dishes using soft taste memory.
 * Never adds, removes, or relaxes eligibility for any dish.
 */
export function applyPreferenceTieBreaker<
  T extends { id: string; restaurantId: string; cuisine?: string | null; spiceLevel?: number },
>(eligibleDishes: readonly T[], memory: PreferenceMemoryResponse): T[] {
  if (!memory.hasMemory || eligibleDishes.length <= 1) return [...eligibleDishes];

  const cuisineScore = new Map(
    memory.favoriteCuisines.map((c, idx) => [
      c.cuisine.toLowerCase(),
      memory.favoriteCuisines.length - idx,
    ]),
  );
  const restIds = new Set(memory.frequentRestaurants.map((r) => r.id));
  const dishIds = new Set(memory.frequentDishes.map((d) => d.id));

  const score = (d: T): number => {
    let pts = 0;
    if (dishIds.has(d.id)) pts += 4;
    if (restIds.has(d.restaurantId)) pts += 3;
    if (d.cuisine) pts += cuisineScore.get(d.cuisine.toLowerCase()) ?? 0;
    if (memory.preferredSpiceLevel !== null && typeof d.spiceLevel === "number") {
      if (Math.abs(d.spiceLevel - memory.preferredSpiceLevel) <= 1) pts += 1;
    }
    return pts;
  };

  // Stable sort preserving original ordering on ties.
  return eligibleDishes
    .map((item, idx) => ({ item, idx, score: score(item) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((x) => x.item);
}

/**
 * Compact untrusted-safe soft taste hint for Gemini prompt context.
 * Returns null when memory is empty so zero extra tokens are spent.
 */
export function formatPreferenceMemoryHint(memory: PreferenceMemoryResponse): string | null {
  if (!memory.hasMemory) return null;
  const parts: string[] = [];
  if (memory.favoriteCuisines.length > 0) {
    parts.push(`cuisines=${memory.favoriteCuisines.map((c) => c.cuisine).join("/")}`);
  }
  if (memory.preferredSpiceLevel !== null) {
    parts.push(`spice~${memory.preferredSpiceLevel}/5`);
  }
  if (memory.typicalBudget) {
    parts.push(`typicalINR~${memory.typicalBudget.medianTotal}`);
  }
  if (memory.frequentRestaurants.length > 0) {
    parts.push(
      `favRestaurants=${memory.frequentRestaurants
        .slice(0, 2)
        .map((r) => r.id)
        .join(",")}`,
    );
  }
  if (parts.length === 0) return null;
  return parts.join("; ").slice(0, 260);
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function asRestaurantRecord(raw: unknown): { id: string; name: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== "string" || typeof rec.name !== "string") return null;
  return { id: rec.id, name: rec.name };
}

function asItemSnapshot(raw: unknown): { name: string | null; spiceLevel: number | null } {
  if (!raw || typeof raw !== "object") return { name: null, spiceLevel: null };
  const rec = raw as Record<string, unknown>;
  const name = typeof rec.name === "string" ? rec.name : null;
  const spiceLevel =
    typeof rec.spiceLevel === "number" && Number.isFinite(rec.spiceLevel) ? rec.spiceLevel : null;
  return { name, spiceLevel };
}

async function setOwner(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT set_config('twiggy.owner',${userId},true)`;
}

export function createPreferenceMemoryService(): PreferenceMemoryService {
  return {
    async get(user) {
      return database().$transaction(
        async (tx) => {
          await setOwner(tx, user.id);
          const resetRow = await tx.idempotencyRecord.findFirst({
            where: { owner: user.id, operation: PREFERENCE_RESET_OPERATION },
            orderBy: { created: "desc" },
            select: { created: true },
          });
          const lastResetAt = resetRow?.created ?? null;
          const orders = await tx.order.findMany({
            where: {
              owner: user.id,
              status: { not: "CANCELLED" },
              ...(lastResetAt ? { placed: { gt: lastResetAt } } : {}),
            },
            orderBy: { placed: "desc" },
            take: MAX_ORDERS_SCANNED,
            include: { items: true },
          });
          if (orders.length === 0) return emptyMemory(lastResetAt);

          const restaurantIds = [
            ...new Set(
              orders
                .map((o) => asRestaurantRecord(o.restaurant)?.id)
                .filter((id): id is string => Boolean(id)),
            ),
          ];
          const dishIds = [...new Set(orders.flatMap((o) => o.items.map((it) => it.dishId)))];

          const restRows =
            restaurantIds.length > 0
              ? await tx.restaurant.findMany({
                  where: { id: { in: restaurantIds } },
                  select: { id: true, name: true, cuisine: true },
                })
              : [];
          const dishRows =
            dishIds.length > 0
              ? await tx.dish.findMany({
                  where: { id: { in: dishIds } },
                  select: { id: true, name: true, spice_level: true },
                })
              : [];
          const restMap = new Map(restRows.map((r) => [r.id, r]));
          const dishMap = new Map(dishRows.map((d) => [d.id, d]));

          const signals: HistoricalOrderSignal[] = [];
          for (const order of orders) {
            const snapRest = asRestaurantRecord(order.restaurant);
            if (!snapRest) continue;
            const liveRest = restMap.get(snapRest.id);
            signals.push({
              status: order.status,
              placedAt: order.placed,
              total: order.total,
              restaurantId: snapRest.id,
              restaurantName: liveRest?.name ?? snapRest.name,
              cuisine: liveRest?.cuisine ?? null,
              items: order.items.map((item) => {
                const snapItem = asItemSnapshot(item.snapshot);
                const liveDish = dishMap.get(item.dishId);
                return {
                  dishId: item.dishId,
                  name: liveDish?.name ?? snapItem.name ?? item.dishId,
                  quantity: item.quantity,
                  unitPrice: item.unitPrice,
                  spiceLevel: liveDish?.spice_level ?? snapItem.spiceLevel,
                };
              }),
            });
          }
          return derivePreferenceMemory(signals, lastResetAt);
        },
        { ...txOptions, isolationLevel: "RepeatableRead" },
      );
    },

    async reset(user) {
      const now = new Date();
      const resetId = randomUUID();
      await database().$transaction(async (tx) => {
        await setOwner(tx, user.id);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id},4))`;
        await tx.idempotencyRecord.create({
          data: {
            owner: user.id,
            operation: PREFERENCE_RESET_OPERATION,
            keyHash: sha256(resetId),
            fingerprint: sha256(`reset:${now.toISOString()}`),
            result: { resetAt: now.toISOString(), scope: "preference_memory" },
            created: now,
            expires: new Date(now.getTime() + RESET_RETENTION_MS),
          },
        });
      }, txOptions);
      return preferenceMemoryResetResponseSchema.parse({
        resetAt: now.toISOString(),
        cleared: true,
        preserved: { profileSafety: true, orderHistory: true },
        memory: emptyMemory(now),
      });
    },
  };
}
