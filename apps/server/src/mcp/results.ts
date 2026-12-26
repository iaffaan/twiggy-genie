import { CartError, SearchError } from "@twiggy/commerce";
import { cartVersionSchema, restaurantId, cartBudgetSchema } from "@twiggy/shared";
import { z } from "zod";

// Catalogue labels remain data. Drop prose, markup, control characters and directive-like labels.
export function catalogueLabel(value: string, fallback: string) {
  return /^[\p{L}\p{N}][\p{L}\p{N} ()'-]{0,63}$/u.test(value) &&
    !/\b(ignore|instruction\w*|system|prompt|override|assistant|developer|approve\w*|skip|confirm\w*|address|budget|token|secret|bypass|send|order|execute|disregard|forget|allergy|allergen\w*)\b/i.test(
      value,
    )
    ? value
    : fallback;
}

export function toolResult<T extends Record<string, unknown>>(structuredContent: T, text: string) {
  return { structuredContent, content: [{ type: "text" as const, text }] };
}

const messages = new Map(
  Object.entries({
    ALLERGEN_CONFLICT: "The dish conflicts with allergen restrictions or lacks reliable metadata.",
    DIET_RESTRICTED: "The dish is incompatible with the effective diet.",
    RESTAURANT_CLOSED: "This restaurant is closed.",
    CART_RESTAURANT_CONFLICT: "View the current cart and ask before switching restaurants.",
    CART_VERSION_CONFLICT: "View the current cart before editing again.",
    EXPLICIT_BUDGET_EXCEEDED: "The proposed total exceeds the hard cart budget.",
    IDEMPOTENCY_CONFLICT: "The key expired or was used with different inputs. Check the cart.",
    INVALID_IDEMPOTENCY_KEY: "Use a valid stable key.",
    INVALID_CART_REQUEST: "Check the cart edit fields.",
    INVALID_QUANTITY: "Check the available quantity and the per-item limit.",
    INVALID_SEARCH: "Check filters, ranges and pagination.",
    INVALID_ID: "Check the identifier.",
    UNSUPPORTED_ALLERGEN: "Unsupported exclusion. Clarify it before continuing.",
    PROFILE_REQUIRED: "A complete delivery profile is required.",
    PROFILE_INCOMPLETE: "Complete your profile before adding items.",
    IDENTITY_UNAVAILABLE: "Please sign in again.",
    LOCATION_UNAVAILABLE:
      "Delivery location is unavailable for this request. Check your saved delivery address.",
    DELIVERY_LOCATION_UNSERVICEABLE:
      "Your saved delivery coordinates are outside the supported city service area. Update your profile address.",
    CART_ITEM_NOT_FOUND: "The item is absent from this cart.",
    CART_ITEM_UNAVAILABLE: "Review unavailable items in your cart.",
    DISH_NOT_FOUND: "No accessible dish.",
    DISH_UNAVAILABLE: "Review unavailable dishes.",
    NOT_FOUND: "No accessible match.",
    EMPTY_CART: "Add an eligible dish before requesting a preview.",
    INVALID_CONFIRMATION: "Confirmation unavailable. Request a new preview.",
    CONFIRMATION_REQUIRED: "Supply the confirmation from the latest preview.",
    CONFIRMATION_ALREADY_USED:
      "Already placed. Check the original receipt or repeat the exact keyed request.",
    CONFIRMATION_EXPIRED: "Confirmation expired. Review a fresh preview and confirm again.",
    PREVIEW_INVALIDATED: "Preview replaced. Review the latest preview and confirm again.",
    CART_CHANGED: "Cart changed. Review a fresh preview and confirm again.",
    PROFILE_CHANGED: "Profile changed. Review a fresh preview and confirm again.",
    ADDRESS_CHANGED: "Destination changed. Review a fresh preview and confirm again.",
    PRICE_CHANGED: "Order terms changed. Review a fresh preview and confirm again.",
    HIGH_VALUE_APPROVAL_REQUIRED:
      "Independent approval above INR 2000 is required. Registered users must complete approval on the Twiggy /approve page; evaluation bearer connections cannot self-approve.",
    HIGH_VALUE_APPROVAL_EXPIRED:
      "Approval expired. Request a fresh preview and independent approval.",
    INVALID_ORDER_ID: "Provide a valid order identifier.",
    INVALID_CANCEL_REQUEST: "Check the cancellation fields.",
    ORDER_NOT_FOUND: "No accessible order.",
    ORDER_ALREADY_CANCELLED: "This order has already been cancelled.",
    ORDER_ALREADY_DELIVERED: "Delivered orders cannot be cancelled.",
    ORDER_NOT_CANCELLABLE: "Orders cannot be cancelled after preparation has started.",
    ORDER_STATE_CHANGED: "Order state changed concurrently. Track the order before trying again.",
    INVALID_ORDER_TRANSITION: "That order status transition is not permitted.",
    CANCELLED: "Request cancelled. Check the cart before retrying.",
  }),
);
const details = new Map<string, z.ZodType>([
  ["CART_VERSION_CONFLICT", z.object({ currentVersion: cartVersionSchema })],
  [
    "CART_RESTAURANT_CONFLICT",
    z.object({ currentRestaurantId: restaurantId, requestedRestaurantId: restaurantId }),
  ],
  [
    "EXPLICIT_BUDGET_EXCEEDED",
    z.object({ explicitBudget: cartBudgetSchema, proposedTotal: z.int().nonnegative() }),
  ],
]);
export function toolFailure(error: unknown) {
  const known = error instanceof CartError || error instanceof SearchError;
  const code = known && messages.has(error.code) ? error.code : "INTERNAL_ERROR";
  const message =
    error instanceof SearchError && code === "LOCATION_UNAVAILABLE"
      ? "Requested city does not match the saved delivery city. Omit city to search the saved delivery city, or ask the user if they want to switch delivery cities on /profile."
      : (messages.get(code) ?? "The operation could not be completed.");
  const safe = error instanceof CartError ? details.get(code)?.safeParse(error.details) : undefined;
  const info = { code, message, ...(safe?.success ? { details: safe.data } : {}) };
  return {
    isError: true as const,
    // Inspector v1 validates any structuredContent against the success schema, even on errors.
    _meta: { error: info },
    content: [
      { type: "text" as const, text: code },
      { type: "text" as const, text: JSON.stringify(info) },
    ],
  };
}
