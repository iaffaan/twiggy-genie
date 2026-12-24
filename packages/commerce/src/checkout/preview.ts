import { isDeepStrictEqual } from "node:util";
import { type Identity, previewResponse } from "@twiggy/shared";
import { makeTxAdapter } from "../cart/repository.js";
import {
  CartError,
  validateProfileForCartMutation,
  effectiveCartRestrictions,
} from "../cart/validation.js";
import { buildCartResponse, assertProposedCart } from "../cart/pricing.js";
import { type Policy } from "../policy.js";
import { current, digest, type Tx } from "./transaction.js";

export function conflict(code: string): never {
  throw new CartError(409, code, "Review the current cart and request a new preview.");
}
export async function snapshot(
  tx: Tx,
  who: Identity,
  policy: Policy,
  expected?: number,
  previous?: { version: number; cartId: string; snapshot: unknown },
) {
  const db = makeTxAdapter(tx);
  const { profile, revision, subject } = await current(tx, who);
  const cart = await db.getOrCreateCart(who.id);
  if (expected !== undefined && cart.version !== expected) conflict("CART_VERSION_CONFLICT");
  if (previous && (cart.version !== previous.version || cart.id !== previous.cartId))
    conflict("CART_CHANGED");
  const rows = await db.listItems(cart.id);
  if (!rows.length)
    throw new CartError(422, "EMPTY_CART", "Add at least one item before checkout.");
  validateProfileForCartMutation(profile);
  const address = profile.address;
  if (!address || !profile.complete)
    throw new CartError(422, "PROFILE_INCOMPLETE", "Complete your delivery profile.");
  const restaurant = cart.restaurant_id ? await db.findRestaurantById(cart.restaurant_id) : null;
  if (!restaurant) conflict("LOCATION_UNAVAILABLE");
  const dishes = await db.findDishesByIds(rows.map((r) => r.dish_id));
  const rules = effectiveCartRestrictions(profile, cart);
  const value = buildCartResponse(
    cart,
    rows,
    profile,
    restaurant,
    new Map(dishes.map((d) => [d.id, d])),
    rules,
    policy,
  );
  assertProposedCart(value, rules.explicitBudget);
  if (!value.checkoutEligible || value.etaMinutes === null) conflict("CART_CHANGED");
  const summary = {
    restaurant: { id: restaurant.id, name: restaurant.name },
    delivery: { city: address.city, label: address.label, simulated: address.simulated },
    items: value.items,
    subtotal: value.subtotal,
    deliveryFee: value.deliveryFee,
    total: value.total,
    etaMinutes: value.etaMinutes,
  };
  const binding = {
    summary,
    profileHash: digest(
      JSON.stringify([
        profile.city,
        profile.diet,
        [...profile.allergens].sort(),
        profile.budget,
        revision[0],
      ]),
    ),
    addressHash: digest(JSON.stringify([address, revision[1]])),
    restrictions: [value.explicitBudget, value.extraDiet, value.extraAllergens],
  };
  if (previous) {
    const old = previous.snapshot;
    if (!old || typeof old !== "object") conflict("PREVIEW_INVALIDATED");
    if (!("addressHash" in old) || old.addressHash !== binding.addressHash)
      conflict("ADDRESS_CHANGED");
    if (!("profileHash" in old) || old.profileHash !== binding.profileHash)
      conflict("PROFILE_CHANGED");
    if (!isDeepStrictEqual(old, binding)) conflict("PRICE_CHANGED");
  }
  return { cart, address, subject, value, summary, binding };
}
export function display(
  state: Awaited<ReturnType<typeof snapshot>>,
  confirmationId: string,
  expires: Date,
) {
  return previewResponse.parse({
    ...state.summary,
    confirmationId,
    cartVersion: state.cart.version,
    expiresAt: expires.toISOString(),
    requiresConfirmation: true,
    requiresHighValueApproval: state.value.requiresHighValueApproval,
    warnings: state.value.warnings,
  });
}
