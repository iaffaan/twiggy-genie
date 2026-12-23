import { randomUUID } from "node:crypto";
import { database, type Prisma } from "@twiggy/database";
import type { Preference } from "@twiggy/shared";
import type { CartDishRow, CartItemRow, CartRecord, CartRestaurantRow } from "./validation.js";

export type CartUpdateData = {
  restaurant_id?: string | null;
  version?: number;
  explicit_budget?: number | null;
  extra_allergens?: string[];
  extra_diet?: Preference | null;
};

export type CartTx = {
  getOrCreateCart(userId: string): Promise<CartRecord>;
  listItems(cartId: string): Promise<CartItemRow[]>;
  findDishesByIds(dishIds: string[]): Promise<CartDishRow[]>;
  findRestaurantById(restaurantId: string): Promise<CartRestaurantRow | null>;
  upsertItem(cartId: string, dishId: string, quantity: number): Promise<CartItemRow>;
  updateItemQuantity(cartId: string, dishId: string, quantity: number): Promise<void>;
  deleteItem(cartId: string, dishId: string): Promise<number>;
  deleteAllItems(cartId: string): Promise<number>;
  updateCart(cartId: string, data: CartUpdateData): Promise<CartRecord>;
};

export type CartStore = {
  transact<T>(
    owner: string,
    options: { mutate: boolean },
    fn: (tx: CartTx) => Promise<T>,
  ): Promise<T>;
};

const txOptions = { timeout: 20000, maxWait: 10000 };
const maxRetries = 3;

function isRetryableDbError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  return code === "P2034" || code === "40001" || code === "40P01";
}

function makeTxAdapter(tx: Prisma.TransactionClient): CartTx {
  return {
    async getOrCreateCart(userId: string): Promise<CartRecord> {
      const existing = await tx.cart.findUnique({
        where: { user_id: userId },
        select: {
          id: true,
          user_id: true,
          restaurant_id: true,
          version: true,
          explicit_budget: true,
          extra_allergens: true,
          extra_diet: true,
        },
      });
      if (existing) return existing;
      // Serialize initial cart creation per owner so concurrent GET/POST never create duplicate carts.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 2))`;
      const recheck = await tx.cart.findUnique({
        where: { user_id: userId },
        select: {
          id: true,
          user_id: true,
          restaurant_id: true,
          version: true,
          explicit_budget: true,
          extra_allergens: true,
          extra_diet: true,
        },
      });
      if (recheck) return recheck;
      return tx.cart.create({
        data: {
          id: randomUUID(),
          user_id: userId,
          restaurant_id: null,
          version: 0,
          explicit_budget: null,
          extra_allergens: [],
          extra_diet: null,
        },
        select: {
          id: true,
          user_id: true,
          restaurant_id: true,
          version: true,
          explicit_budget: true,
          extra_allergens: true,
          extra_diet: true,
        },
      });
    },

    async listItems(cartId: string): Promise<CartItemRow[]> {
      return tx.cartItem.findMany({
        where: { cart_id: cartId },
        orderBy: { dish_id: "asc" },
        select: {
          id: true,
          cart_id: true,
          dish_id: true,
          quantity: true,
        },
      });
    },

    async findDishesByIds(dishIds: string[]): Promise<CartDishRow[]> {
      if (dishIds.length === 0) return [];
      return tx.dish.findMany({
        where: { id: { in: dishIds } },
        select: {
          id: true,
          restaurant_id: true,
          name: true,
          veg_type: true,
          jain_friendly: true,
          spice_level: true,
          allergens: true,
          price: true,
          prep_minutes: true,
        },
      });
    },

    async findRestaurantById(restaurantId: string): Promise<CartRestaurantRow | null> {
      return tx.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          id: true,
          name: true,
          city: true,
          lat: true,
          lng: true,
          is_open: true,
          open_hours: true,
        },
      });
    },

    async upsertItem(cartId: string, dishId: string, quantity: number): Promise<CartItemRow> {
      return tx.cartItem.upsert({
        where: { cart_id_dish_id: { cart_id: cartId, dish_id: dishId } },
        create: { id: randomUUID(), cart_id: cartId, dish_id: dishId, quantity },
        update: { quantity },
        select: {
          id: true,
          cart_id: true,
          dish_id: true,
          quantity: true,
        },
      });
    },

    async updateItemQuantity(cartId: string, dishId: string, quantity: number): Promise<void> {
      await tx.cartItem.update({
        where: { cart_id_dish_id: { cart_id: cartId, dish_id: dishId } },
        data: { quantity },
      });
    },

    async deleteItem(cartId: string, dishId: string): Promise<number> {
      const result = await tx.cartItem.deleteMany({
        where: { cart_id: cartId, dish_id: dishId },
      });
      return result.count;
    },

    async deleteAllItems(cartId: string): Promise<number> {
      const result = await tx.cartItem.deleteMany({
        where: { cart_id: cartId },
      });
      return result.count;
    },

    async updateCart(cartId: string, data: CartUpdateData): Promise<CartRecord> {
      return tx.cart.update({
        where: { id: cartId },
        data,
        select: {
          id: true,
          user_id: true,
          restaurant_id: true,
          version: true,
          explicit_budget: true,
          extra_allergens: true,
          extra_diet: true,
        },
      });
    },
  };
}

export const prismaCartStore: CartStore = {
  async transact<T>(
    owner: string,
    options: { mutate: boolean },
    fn: (tx: CartTx) => Promise<T>,
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await database().$transaction(async (tx) => {
          await tx.$queryRaw`SELECT set_config('twiggy.owner', ${owner}, true)`;
          if (options.mutate) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${owner}, 2))`;
          }
          return fn(makeTxAdapter(tx));
        }, txOptions);
      } catch (error) {
        attempt += 1;
        if (attempt >= maxRetries || !isRetryableDbError(error)) throw error;
      }
    }
  },
};
