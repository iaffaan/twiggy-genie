import { CartError, checkout } from "@twiggy/commerce";
import type { Receipt } from "@twiggy/shared";
import type { RegisterTools, RequestContext } from "./server.js";
import { placeInput, placeOutput, previewInput, previewOutput } from "./schemas.js";
import { catalogueLabel, toolFailure, toolResult } from "./results.js";

const write = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

// Checkout reloads the active profile under both owner locks. No separate profile read here.
async function invoke(
  context: RequestContext,
  signal: AbortSignal,
  work: () => Promise<ReturnType<typeof toolResult>>,
) {
  try {
    if (context.signal.aborted || signal.aborted)
      return toolFailure(new CartError(409, "CANCELLED", "Cancelled"));
    return await work();
  } catch (error) {
    return toolFailure(error);
  }
}

function summary(
  value: Pick<
    Receipt,
    "restaurant" | "delivery" | "items" | "subtotal" | "deliveryFee" | "total" | "etaMinutes"
  >,
) {
  const { restaurant, delivery, items, subtotal, deliveryFee, total, etaMinutes } = value;
  return {
    restaurant: { id: restaurant.id, name: catalogueLabel(restaurant.name, restaurant.id) },
    delivery: { city: delivery.city, simulated: delivery.simulated },
    items: items.map(({ dishId, name, quantity, unitPrice, subtotal }) => ({
      dishId,
      name: catalogueLabel(name, dishId),
      quantity,
      unitPrice,
      subtotal,
    })),
    currency: "INR" as const,
    subtotal,
    deliveryFee,
    total,
    etaMinutes,
  };
}

export function checkoutTools(orders = checkout()): RegisterTools {
  return (server, context) => {
    server.registerTool(
      "preview_order",
      {
        description:
          "Review the current cart in INR. Replaces previous pending previews. Present all terms and warnings and wait for explicit user confirmation. Never places or approves an order. Pass confirmationId from the preview only to place_order after explicit user consent; never repeat it in user-facing replies or logs.",
        inputSchema: previewInput,
        outputSchema: previewOutput,
        annotations: { ...write, idempotentHint: false },
      },
      ({ expectedVersion }, ctx) =>
        invoke(context, ctx.mcpReq.signal, async () => {
          const preview = await orders.preview(context.user, {
            expectedCartVersion: expectedVersion,
          });
          const {
            confirmationId,
            cartVersion,
            expiresAt,
            requiresConfirmation,
            requiresHighValueApproval,
          } = preview;
          const confirmationInstructions = requiresHighValueApproval
            ? "Independent approval is required above INR 2000. Registered users must approve in the trusted Twiggy browser page (/approve). Evaluation bearer connections cannot self-approve."
            : "Show this preview and wait for explicit user confirmation before calling place_order. If it expires, preview and ask again.";
          const data = previewOutput.parse({
            ...summary(preview),
            cartVersion,
            confirmationId,
            expiresAt,
            requiresConfirmation,
            requiresHighValueApproval,
            confirmationInstructions,
            warnings: preview.warnings.map(({ code, dishId }) => ({ code, dishId })),
          });
          return toolResult(
            data,
            [
              `Cart v${cartVersion} • ${data.restaurant.name} (${data.restaurant.id}) • ${data.delivery.city}${data.delivery.simulated ? " (simulated)" : ""}`,
              ...data.items.map(
                (i) =>
                  `${i.name} (${i.dishId}) × ${i.quantity} at INR ${i.unitPrice} = INR ${i.subtotal}`,
              ),
              `INR ${data.subtotal} + delivery ${data.deliveryFee} = INR ${data.total} • ETA ${data.etaMinutes} min`,
              ...data.warnings.map((w) => w.code),
              `Expires ${expiresAt}. ${confirmationInstructions}`,
              `confirmationId: ${confirmationId} (use only when calling place_order after explicit user consent; never repeat in user-facing text or logs)`,
            ].join("\n"),
          );
        }),
    );

    server.registerTool(
      "place_order",
      {
        description:
          "Place the simulated order only after explicit user consent to the latest unexpired preview. Above INR 2000 independent approval is mandatory. Retry uncertain results with the same confirmationId and idempotencyKey.",
        inputSchema: placeInput,
        outputSchema: placeOutput,
        annotations: { ...write, idempotentHint: true },
      },
      ({ confirmationId, idempotencyKey }, ctx) =>
        invoke(context, ctx.mcpReq.signal, async () => {
          const receipt = await orders.place(context.user, { confirmationId }, idempotencyKey);
          const { orderId, placedAt, status } = receipt;
          const data = placeOutput.parse({ ...summary(receipt), orderId, placedAt, status });
          return toolResult(
            data,
            `Simulated order ${orderId} placed at ${placedAt} • INR ${data.total} • ETA ${data.etaMinutes} min.`,
          );
        }),
    );
  };
}
