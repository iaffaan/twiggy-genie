import { current, replay } from "../checkout/transaction.js";
import {
  addCartItemSchema,
  cartResponseSchema,
  cartDishIdParamSchema,
  cartVersionOnlySchema,
  replaceCartItemSchema,
  setCartItemQuantitySchema,
  type CartResponse,
  type Profile,
} from "@twiggy/shared";
import { baseline, type Policy } from "../policy.js";
import { assertProposedCart, buildCartResponse } from "./pricing.js";
import { prismaCartStore, type CartStore, type CartTx } from "./repository.js";
import {
  CartError,
  assertDishEligibleForCart,
  effectiveCartRestrictions,
  validateAddedQuantity,
  validatePositiveQuantity,
  validateProfileForCartMutation,
  type CartDishRow,
  type CartItemRow,
  type CartRecord,
  type CartRestaurantRow,
  type CartRestrictions,
} from "./validation.js";

function mapValidationIssue(error: { issues: { path: PropertyKey[] }[] }): CartError {
  if (error.issues.some((i) => i.path[0] === "quantity")) {
    return new CartError(
      400,
      "INVALID_QUANTITY",
      "Quantity must be a whole number between 1 and 50.",
    );
  }
  if (error.issues.some((i) => i.path[0] === "excludeAllergens")) {
    return new CartError(400, "UNSUPPORTED_ALLERGEN", "Use supported allergen exclusions.");
  }
  return new CartError(400, "INVALID_CART_REQUEST", "Check request fields and values.");
}

function assertExpectedVersion(cart: CartRecord, expectedVersion: number | undefined): void {
  if (expectedVersion !== undefined && cart.version !== expectedVersion) {
    throw new CartError(
      409,
      "CART_VERSION_CONFLICT",
      "Cart has changed. Refresh the cart and try again.",
      { expectedVersion, currentVersion: cart.version },
    );
  }
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, idx) => v === b[idx]);
}

function restrictionsChanged(cart: CartRecord, rules: CartRestrictions): boolean {
  return (
    cart.explicit_budget !== rules.explicitBudget ||
    cart.extra_diet !== rules.extraDiet ||
    !sameStringArray([...cart.extra_allergens].sort(), rules.extraAllergens)
  );
}

async function hydrate(
  tx: CartTx,
  cart: CartRecord,
  items: CartItemRow[],
  profile: Profile,
  rules: CartRestrictions,
  policy: Policy,
  knownDishes?: Map<string, CartDishRow>,
  knownRestaurant?: CartRestaurantRow | null,
): Promise<CartResponse> {
  const dishIds = items.map((i) => i.dish_id);
  const missingIds = dishIds.filter((id) => !knownDishes?.has(id));
  const fetchedDishes = missingIds.length > 0 ? await tx.findDishesByIds(missingIds) : [];
  const dishesById = new Map<string, CartDishRow>(knownDishes);
  for (const d of fetchedDishes) dishesById.set(d.id, d);

  let restaurant: CartRestaurantRow | null = null;
  if (cart.restaurant_id) {
    if (knownRestaurant && knownRestaurant.id === cart.restaurant_id) {
      restaurant = knownRestaurant;
    } else {
      restaurant = await tx.findRestaurantById(cart.restaurant_id);
    }
  }
  return buildCartResponse(cart, items, profile, restaurant, dishesById, rules, policy);
}

function assertSameRestaurant(
  cart: CartRecord,
  targetRestaurant: CartRestaurantRow,
  currentItems: CartItemRow[],
): void {
  if (cart.restaurant_id && currentItems.length > 0 && cart.restaurant_id !== targetRestaurant.id) {
    throw new CartError(
      409,
      "CART_RESTAURANT_CONFLICT",
      "Your cart already contains items from another restaurant. Clear the cart before switching restaurants.",
      {
        currentRestaurantId: cart.restaurant_id,
        requestedRestaurantId: targetRestaurant.id,
        requestedRestaurantName: targetRestaurant.name,
      },
    );
  }
}

export function createCartService(store: CartStore = prismaCartStore, policy: Policy = baseline) {
  function mutate(
    initial: Profile,
    op: string,
    key: string | undefined,
    request: object,
    run: (tx: CartTx, profile: Profile) => Promise<CartResponse>,
  ) {
    return store.transact(initial.id, { mutate: true }, async (tx) => {
      if (!tx.db) {
        if (key !== undefined) throw new Error("Durable cart storage required");
        return run(tx, initial);
      }
      const { profile } = await current(tx.db, initial);
      return replay(
        tx.db,
        profile.id,
        op,
        key,
        request,
        (x) => cartResponseSchema.parse(x),
        () => run(tx, profile),
      );
    });
  }
  return {
    async getCart(initial: Profile): Promise<CartResponse> {
      return store.transact(initial.id, { mutate: false }, async (tx) => {
        const profile = tx.db ? (await current(tx.db, initial)).profile : initial;
        const cart = await tx.getOrCreateCart(profile.id);
        const items = await tx.listItems(cart.id);
        const rules = effectiveCartRestrictions(profile, cart);
        return hydrate(tx, cart, items, profile, rules, policy);
      });
    },

    async addItem(profile: Profile, input: unknown, key?: string): Promise<CartResponse> {
      const parsed = addCartItemSchema.safeParse(input);
      if (!parsed.success) throw mapValidationIssue(parsed.error);
      const req = parsed.data;

      return mutate(profile, "add", key, req, async (tx, profile) => {
        validateProfileForCartMutation(profile);
        let cart = await tx.getOrCreateCart(profile.id);
        assertExpectedVersion(cart, req.expectedVersion);

        const rules = effectiveCartRestrictions(profile, cart, {
          maxTotal: req.maxTotal,
          excludeAllergens: req.excludeAllergens,
          diet: req.diet,
        });
        const items = await tx.listItems(cart.id);
        const [dish] = await tx.findDishesByIds([req.dishId]);
        const dishRestaurant = dish ? await tx.findRestaurantById(dish.restaurant_id) : null;
        const verified = assertDishEligibleForCart(dish, dishRestaurant, profile, rules);
        assertSameRestaurant(cart, verified.restaurant, items);

        const existing = items.find((i) => i.dish_id === req.dishId);
        const nextQty = validateAddedQuantity(existing?.quantity ?? 0, req.quantity);

        const nextItems: CartItemRow[] = existing
          ? items.map((i) => (i.dish_id === req.dishId ? { ...i, quantity: nextQty } : i))
          : [...items, { id: "pending", cart_id: cart.id, dish_id: req.dishId, quantity: nextQty }];

        const dishesMap = new Map<string, CartDishRow>([[verified.dish.id, verified.dish]]);
        const proposedCart: CartRecord = {
          ...cart,
          restaurant_id: verified.restaurant.id,
          explicit_budget: rules.explicitBudget,
          extra_allergens: rules.extraAllergens,
          extra_diet: rules.extraDiet,
        };
        const preview = await hydrate(
          tx,
          proposedCart,
          nextItems,
          profile,
          rules,
          policy,
          dishesMap,
          verified.restaurant,
        );
        assertProposedCart(preview, rules.explicitBudget);

        await tx.upsertItem(cart.id, req.dishId, nextQty);
        cart = await tx.updateCart(cart.id, {
          restaurant_id: verified.restaurant.id,
          version: cart.version + 1,
          explicit_budget: rules.explicitBudget,
          extra_allergens: rules.extraAllergens,
          extra_diet: rules.extraDiet,
        });
        return hydrate(tx, cart, nextItems, profile, rules, policy, dishesMap, verified.restaurant);
      });
    },

    async setItemQuantity(
      profile: Profile,
      dishIdParam: unknown,
      input: unknown,
      key?: string,
    ): Promise<CartResponse> {
      const idParsed = cartDishIdParamSchema.safeParse({ dishId: dishIdParam });
      if (!idParsed.success) {
        throw new CartError(400, "INVALID_CART_REQUEST", "Check the dish identifier.");
      }
      const parsed = setCartItemQuantitySchema.safeParse(input);
      if (!parsed.success) throw mapValidationIssue(parsed.error);
      const { dishId } = idParsed.data;
      const req = parsed.data;
      const targetQty = validatePositiveQuantity(req.quantity);

      return mutate(profile, "set", key, { dishId, ...req }, async (tx, profile) => {
        let cart = await tx.getOrCreateCart(profile.id);
        assertExpectedVersion(cart, req.expectedVersion);

        const items = await tx.listItems(cart.id);
        const existing = items.find((i) => i.dish_id === dishId);
        if (!existing) {
          throw new CartError(404, "CART_ITEM_NOT_FOUND", "Item is not in your cart.", { dishId });
        }

        const rules = effectiveCartRestrictions(profile, cart);
        if (targetQty === existing.quantity) {
          // No-op update must not increment cart version.
          return hydrate(tx, cart, items, profile, rules, policy);
        }

        const dishes = await tx.findDishesByIds([dishId]);
        const dish = dishes[0];
        const restaurant = cart.restaurant_id
          ? await tx.findRestaurantById(cart.restaurant_id)
          : dish
            ? await tx.findRestaurantById(dish.restaurant_id)
            : null;

        if (!dish || !restaurant) {
          throw new CartError(
            422,
            "CART_ITEM_UNAVAILABLE",
            "This item is no longer available and cannot be updated. Remove it or clear your cart.",
            { dishId },
          );
        }

        if (targetQty > existing.quantity) {
          validateProfileForCartMutation(profile);
          assertDishEligibleForCart(dish, restaurant, profile, rules);
        }

        const nextItems = items.map((i) =>
          i.dish_id === dishId ? { ...i, quantity: targetQty } : i,
        );
        const dishesMap = new Map<string, CartDishRow>([[dish.id, dish]]);
        const preview = await hydrate(
          tx,
          cart,
          nextItems,
          profile,
          rules,
          policy,
          dishesMap,
          restaurant,
        );
        if (targetQty > existing.quantity) {
          assertProposedCart(preview, rules.explicitBudget);
        }

        await tx.updateItemQuantity(cart.id, dishId, targetQty);
        cart = await tx.updateCart(cart.id, { version: cart.version + 1 });
        return hydrate(tx, cart, nextItems, profile, rules, policy, dishesMap, restaurant);
      });
    },

    async removeItem(
      profile: Profile,
      dishIdParam: unknown,
      input: unknown = {},
      key?: string,
    ): Promise<CartResponse> {
      const idParsed = cartDishIdParamSchema.safeParse({ dishId: dishIdParam });
      if (!idParsed.success) {
        throw new CartError(400, "INVALID_CART_REQUEST", "Check the dish identifier.");
      }
      const parsed = cartVersionOnlySchema.safeParse(input);
      if (!parsed.success) throw mapValidationIssue(parsed.error);
      const { dishId } = idParsed.data;

      return mutate(profile, "remove", key, { dishId, ...parsed.data }, async (tx, profile) => {
        let cart = await tx.getOrCreateCart(profile.id);
        assertExpectedVersion(cart, parsed.data.expectedVersion);

        const deleted = await tx.deleteItem(cart.id, dishId);
        if (deleted === 0) {
          throw new CartError(404, "CART_ITEM_NOT_FOUND", "Item is not in your cart.", { dishId });
        }

        const remaining = await tx.listItems(cart.id);
        const nextRestaurantId = remaining.length === 0 ? null : cart.restaurant_id;
        cart = await tx.updateCart(cart.id, {
          restaurant_id: nextRestaurantId,
          version: cart.version + 1,
        });
        const rules = effectiveCartRestrictions(profile, cart);
        return hydrate(tx, cart, remaining, profile, rules, policy);
      });
    },

    async replaceItem(
      profile: Profile,
      dishIdParam: unknown,
      input: unknown,
      key?: string,
    ): Promise<CartResponse> {
      const idParsed = cartDishIdParamSchema.safeParse({ dishId: dishIdParam });
      if (!idParsed.success) {
        throw new CartError(400, "INVALID_CART_REQUEST", "Check the dish identifier.");
      }
      const parsed = replaceCartItemSchema.safeParse(input);
      if (!parsed.success) throw mapValidationIssue(parsed.error);
      const originalDishId = idParsed.data.dishId;
      const req = parsed.data;

      return mutate(profile, "replace", key, { originalDishId, ...req }, async (tx, profile) => {
        validateProfileForCartMutation(profile);
        let cart = await tx.getOrCreateCart(profile.id);
        assertExpectedVersion(cart, req.expectedVersion);

        const items = await tx.listItems(cart.id);
        const existing = items.find((i) => i.dish_id === originalDishId);
        if (!existing) {
          throw new CartError(404, "CART_ITEM_NOT_FOUND", "Original item is not in your cart.", {
            dishId: originalDishId,
          });
        }

        const replaceQty =
          req.quantity === undefined ? existing.quantity : validatePositiveQuantity(req.quantity);
        if (replaceQty > existing.quantity) {
          throw new CartError(
            400,
            "INVALID_QUANTITY",
            "Cannot replace more servings than are currently in the cart.",
            { existingQuantity: existing.quantity, requestedQuantity: replaceQty },
          );
        }

        const rules = effectiveCartRestrictions(profile, cart, {
          maxTotal: req.maxTotal,
          excludeAllergens: req.excludeAllergens,
          diet: req.diet,
        });
        const [replacementDish] = await tx.findDishesByIds([req.replacementDishId]);
        const replacementRestaurant = replacementDish
          ? await tx.findRestaurantById(replacementDish.restaurant_id)
          : null;
        const verified = assertDishEligibleForCart(
          replacementDish,
          replacementRestaurant,
          profile,
          rules,
        );

        // Enforce single-restaurant policy against the active cart (even on full replacement when unrelated items exist).
        // For full replacement of the sole item in the cart, disallow cross-restaurant replacement per specification.
        assertSameRestaurant(cart, verified.restaurant, items);

        const changedRestrictions = restrictionsChanged(cart, rules);
        if (req.replacementDishId === originalDishId) {
          // Replacing a dish with itself is a validated no-op unless active restrictions tightened.
          if (!changedRestrictions) {
            const dishesMap = new Map<string, CartDishRow>([[verified.dish.id, verified.dish]]);
            return hydrate(tx, cart, items, profile, rules, policy, dishesMap, verified.restaurant);
          }
          const dishesMap = new Map<string, CartDishRow>([[verified.dish.id, verified.dish]]);
          const preview = await hydrate(
            tx,
            {
              ...cart,
              explicit_budget: rules.explicitBudget,
              extra_allergens: rules.extraAllergens,
              extra_diet: rules.extraDiet,
            },
            items,
            profile,
            rules,
            policy,
            dishesMap,
            verified.restaurant,
          );
          assertProposedCart(preview, rules.explicitBudget);
          cart = await tx.updateCart(cart.id, {
            version: cart.version + 1,
            explicit_budget: rules.explicitBudget,
            extra_allergens: rules.extraAllergens,
            extra_diet: rules.extraDiet,
          });
          return hydrate(tx, cart, items, profile, rules, policy, dishesMap, verified.restaurant);
        }

        const existingReplacement = items.find((i) => i.dish_id === req.replacementDishId);
        const mergedQty = validateAddedQuantity(existingReplacement?.quantity ?? 0, replaceQty);
        const remainingOriginalQty = existing.quantity - replaceQty;

        const nextItems: CartItemRow[] = [];
        let insertedReplacement = false;
        for (const item of items) {
          if (item.dish_id === originalDishId) {
            if (remainingOriginalQty > 0) {
              nextItems.push({ ...item, quantity: remainingOriginalQty });
            }
          } else if (item.dish_id === req.replacementDishId) {
            nextItems.push({ ...item, quantity: mergedQty });
            insertedReplacement = true;
          } else {
            nextItems.push(item);
          }
        }
        if (!insertedReplacement) {
          nextItems.push({
            id: "pending",
            cart_id: cart.id,
            dish_id: req.replacementDishId,
            quantity: mergedQty,
          });
        }

        const dishesMap = new Map<string, CartDishRow>([[verified.dish.id, verified.dish]]);
        const proposedCart: CartRecord = {
          ...cart,
          restaurant_id: verified.restaurant.id,
          explicit_budget: rules.explicitBudget,
          extra_allergens: rules.extraAllergens,
          extra_diet: rules.extraDiet,
        };
        const preview = await hydrate(
          tx,
          proposedCart,
          nextItems,
          profile,
          rules,
          policy,
          dishesMap,
          verified.restaurant,
        );
        assertProposedCart(preview, rules.explicitBudget);

        if (remainingOriginalQty === 0) {
          await tx.deleteItem(cart.id, originalDishId);
        } else {
          await tx.updateItemQuantity(cart.id, originalDishId, remainingOriginalQty);
        }
        await tx.upsertItem(cart.id, req.replacementDishId, mergedQty);

        cart = await tx.updateCart(cart.id, {
          restaurant_id: verified.restaurant.id,
          version: cart.version + 1,
          explicit_budget: rules.explicitBudget,
          extra_allergens: rules.extraAllergens,
          extra_diet: rules.extraDiet,
        });
        return hydrate(tx, cart, nextItems, profile, rules, policy, dishesMap, verified.restaurant);
      });
    },

    async clearCart(profile: Profile, input: unknown = {}, key?: string): Promise<CartResponse> {
      const parsed = cartVersionOnlySchema.safeParse(input);
      if (!parsed.success) throw mapValidationIssue(parsed.error);

      return mutate(profile, "clear", key, parsed.data, async (tx, profile) => {
        let cart = await tx.getOrCreateCart(profile.id);
        assertExpectedVersion(cart, parsed.data.expectedVersion);

        const deleted = await tx.deleteAllItems(cart.id);
        const rules = effectiveCartRestrictions(profile, cart);
        if (deleted === 0 && cart.restaurant_id === null) {
          // Clearing an already empty cart is idempotent and does not increment version.
          return buildCartResponse(cart, [], profile, null, new Map(), rules, policy);
        }

        cart = await tx.updateCart(cart.id, {
          restaurant_id: null,
          version: cart.version + 1,
        });
        return buildCartResponse(cart, [], profile, null, new Map(), rules, policy);
      });
    },
  };
}

export type CartService = ReturnType<typeof createCartService>;
