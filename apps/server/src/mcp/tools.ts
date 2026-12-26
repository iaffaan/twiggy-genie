import { z } from "zod";
import {
  CartError,
  SearchError,
  catalogue,
  createCartService,
  restrictions,
  type CartService,
} from "@twiggy/commerce";
import {
  discoveryResponseSchema,
  discoverySchema,
  menuResponseSchema,
  type CartResponse,
  type Profile,
} from "@twiggy/shared";
import type { RegisterTools, RequestContext } from "./server.js";
import {
  cartOutput,
  editInput,
  menuInput,
  menuOutput,
  searchInput,
  searchOutput,
  viewInput,
  type Edit,
} from "./schemas.js";
import { catalogueLabel, toolFailure, toolResult } from "./results.js";
import { checkoutTools } from "./checkout.js";
import { lifecycleTools } from "./lifecycle.js";

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const notice = "Allergens are listed ingredients only. An empty list does not rule out traces.";
async function run(
  context: RequestContext,
  signal: AbortSignal,
  work: (profile: Profile) => Promise<ReturnType<typeof toolResult>>,
  onError?: (error: unknown) => void,
) {
  const cancelled = () => context.signal.aborted || signal.aborted;
  const stop = () => toolFailure(new CartError(409, "CANCELLED", "Cancelled"));
  try {
    if (cancelled()) return stop();
    const profile = await context.loadProfile();
    if (cancelled()) return stop();
    if (
      !profile ||
      typeof profile === "string" ||
      profile.id !== context.user.id ||
      profile.kind !== context.user.kind
    )
      return toolFailure(new CartError(404, "IDENTITY_UNAVAILABLE", "Unavailable"));
    return await work(profile);
  } catch (error) {
    onError?.(error);
    return toolFailure(error);
  }
}

function applied(profile: Profile, filters: z.infer<typeof searchInput>, openDefault: boolean) {
  const q = discoverySchema.parse(filters);
  const rules = restrictions(profile, q);
  return {
    categories: rules.categories,
    jain: rules.jain,
    excludeAllergens: [...rules.excluded].sort(),
    maxTotal: rules.budget,
    openOnly: q.openOnly ?? openDefault,
  };
}

function restaurantLabel<
  T extends { id: string; name: string; cuisine: string; openHours: string },
>(row: T) {
  const { openHours, ...data } = row;
  void openHours;
  return {
    ...data,
    name: catalogueLabel(row.name, row.id),
    cuisine: catalogueLabel(row.cuisine, "Unspecified"),
  };
}

function edit(cart: CartService, profile: Profile, input: Edit) {
  const { action = "add", dishId, idempotencyKey: key, ...body } = input;
  switch (action) {
    case "add":
      return cart.addItem(profile, { dishId, ...body }, key);
    case "set":
      return cart.setItemQuantity(profile, dishId, body, key);
    case "remove":
      return cart.removeItem(profile, dishId, body, key);
    case "replace":
      return cart.replaceItem(profile, dishId, body, key);
    case "clear":
      return cart.clearCart(profile, body, key);
  }
}

function cartResult(value: CartResponse) {
  const { id, restaurant, items, warnings, ...summary } = value;
  void id;
  const data = cartOutput.parse({
    ...summary,
    restaurant: restaurant && {
      id: restaurant.id,
      isOpen: restaurant.isOpen,
      name: restaurant.name && catalogueLabel(restaurant.name, restaurant.id),
    },
    items: items.map((item) => ({
      ...item,
      name: item.name && catalogueLabel(item.name, item.dishId),
    })),
    warnings: warnings.map(({ code, dishId }) => ({ code, dishId })),
  });
  const status = data.checkoutEligible ? "Eligible for preview only." : "Ineligible for preview.";
  const eta =
    data.etaMinutes !== null
      ? data.etaMinutes + " min"
      : data.itemCount === 0
        ? "Cart is empty"
        : "ETA unavailable";
  return toolResult(
    data,
    [
      "Cart v" + data.version + " • INR " + data.total + " • " + eta + ". " + status,
      ...items.map(
        (item) =>
          item.dishId +
          " × " +
          item.quantity +
          " • " +
          (item.subtotal !== null ? "INR " + item.subtotal : "price unavailable"),
      ),
      ...warnings.map((w) => w.code),
    ].join("\n"),
  );
}

export function commerceTools(
  search = catalogue(),
  cart = createCartService(),
  orders?: Parameters<typeof checkoutTools>[0],
  lifecycle?: Parameters<typeof lifecycleTools>[0],
): RegisterTools {
  const registerCheckout = checkoutTools(orders);
  const registerLifecycle = lifecycleTools(lifecycle);
  return (server, context) => {
    server.registerTool(
      "search_restaurants",
      {
        description:
          "Find restaurants in your delivery city with at least one dish meeting all filters. Omit city unless the user explicitly names one; the server uses the user's saved delivery city automatically when omitted. q matches restaurant name, cuisine, restaurant ID, dish name, or dish ID. Open by default. Cheapest example and fastest ETA can differ. When 0 matches are returned, filterDiagnostics explains whether matching items existed in your city but were filtered out by constraints. Repeat explicit restrictions when editing the cart.",
        inputSchema: searchInput,
        outputSchema: searchOutput,
        annotations: read,
      },
      (args, ctx) =>
        run(
          context,
          ctx.mcpReq.signal,
          async (profile) => {
            const page = discoveryResponseSchema.parse(await search(profile, "discovery", args));
            const items = page.items.map((row) => ({
              ...restaurantLabel(row),
              representative: {
                ...row.representative,
                name: catalogueLabel(row.representative.name, row.representative.id),
              },
            }));
            const result = searchOutput.parse({
              ...page,
              items,
              applied: applied(profile, args, true),
            });
            return toolResult(
              result,
              items.length
                ? items
                    .map(
                      (r) =>
                        r.name +
                        " (" +
                        r.id +
                        ") • " +
                        r.matchingDishes +
                        " matches • " +
                        r.representative.name +
                        " (" +
                        r.representative.id +
                        ") INR " +
                        r.cheapestTotal +
                        " • " +
                        r.representative.etaMinutes +
                        " min" +
                        (r.orderable ? "" : " • closed"),
                    )
                    .join("\n")
                : page.filterDiagnostics?.existedInCity
                  ? "No matching restaurants meet all active filters. Matching items exist in your city but were filtered out by: " +
                    Object.entries(page.filterDiagnostics.blockedBy)
                      .map(([k, v]) => `${k} (${v})`)
                      .join(", ") +
                    ". Do not claim the item does not exist; explain these blocking constraints without relaxing restrictions."
                  : "No matching restaurants on this page. Filters retained.",
            );
          },
          (error) => {
            if (error instanceof SearchError && error.code === "LOCATION_UNAVAILABLE") {
              console.warn(
                JSON.stringify({
                  event: "mcp_tool_error",
                  toolName: "search_restaurants",
                  errorCode: error.code,
                  hasExplicitCityArg: args.city !== undefined,
                }),
              );
            }
          },
        ),
    );
    server.registerTool(
      "get_menu",
      {
        description:
          "Get a personalized menu by restaurantId. q matches dish names or IDs. Use original IDs to distinguish duplicates. Closed menus are informational. " +
          notice,
        inputSchema: menuInput,
        outputSchema: menuOutput,
        annotations: read,
      },
      (args, ctx) =>
        run(context, ctx.mcpReq.signal, async (profile) => {
          const page = menuResponseSchema.parse(
            await search(profile, "menu", args, args.restaurantId),
          );
          const items = page.items.map(
            ({
              id,
              name,
              restaurantId,
              price,
              vegType,
              jainFriendly,
              allergens,
              spiceLevel,
              prepMinutes,
              rating,
              orderable,
              isOpen,
              distanceKm,
              travelMinutes,
              etaMinutes,
              subtotal,
              deliveryFee,
              estimatedTotal,
            }) => ({
              id,
              name: catalogueLabel(name, id),
              restaurantId,
              price,
              vegType,
              jainFriendly,
              allergens,
              spiceLevel,
              prepMinutes,
              rating,
              orderable,
              isOpen,
              distanceKm,
              travelMinutes,
              etaMinutes,
              subtotal,
              deliveryFee,
              estimatedTotal,
            }),
          );
          const result = menuOutput.parse({
            ...page,
            restaurant: restaurantLabel(page.restaurant),
            items,
            applied: applied(profile, args, false),
          });
          return toolResult(
            result,
            [
              page.restaurant.isOpen ? "Open." : "Closed. These dishes cannot be ordered.",
              items.length
                ? items
                    .map(
                      (d) =>
                        d.id +
                        " • INR " +
                        d.estimatedTotal +
                        " • " +
                        d.etaMinutes +
                        " min • spice " +
                        d.spiceLevel,
                    )
                    .join("\n")
                : "No matching dishes on this page. Filters retained.",
              notice,
            ].join("\n"),
          );
        }),
    );
    server.registerTool(
      "add_to_cart",
      {
        description:
          "Edit one restaurant cart by dishId. Add one by default, set an absolute quantity, remove a line, replace all or part with replacementDishId, or clear deliberately without dishId. Only add and replace take diet, excludeAllergens and maxTotal. Carry explicit limits forward. Use expectedVersion and retry the same idempotencyKey. Never places an order.",
        inputSchema: editInput,
        outputSchema: cartOutput,
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      (args, ctx) =>
        run(context, ctx.mcpReq.signal, async (profile) =>
          cartResult(await edit(cart, profile, args)),
        ),
    );
    server.registerTool(
      "view_cart",
      {
        description:
          "Read your cart, current quantities, prices in INR, version, restrictions and warnings. checkoutEligible permits a preview only. No purchase is authorized.",
        inputSchema: viewInput,
        outputSchema: cartOutput,
        annotations: read,
      },
      (_args, ctx) =>
        run(context, ctx.mcpReq.signal, async (profile) => cartResult(await cart.getCart(profile))),
    );
    registerCheckout(server, context);
    registerLifecycle(server, context);
  };
}
