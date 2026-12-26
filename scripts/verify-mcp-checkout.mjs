import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

// One winning purchase covers consent, a different-key race and durable replay.
// Use owner-scoped REST history and tracking as independent observers only.
export async function verifyCheckout({
  api,
  issue,
  connect,
  list,
  timed,
  check,
  stage,
  revoke,
  denied,
}) {
  stage("synthetic checkout owners");
  const profile = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 };
  const a = await issue(profile);
  const b = await issue(profile);
  check(a !== b);
  const client = await connect(a, "auto", "modernConnect");
  const other = await connect(b, "legacy", "legacyConnect");
  await list(client, "list");
  await list(other, "legacyList");

  async function call(name, args = {}, label = name, who = client) {
    stage(label);
    const r = await timed(label, () => who.callTool({ name, arguments: args }, { timeout: 45000 }));
    const wire = JSON.stringify(r);
    check(
      !/tg_eval_|challengeId|postgres|prisma|stack|userId|cartId|coordinates|street/i.test(wire),
    );
    if (args.confirmationId) check(!wire.includes(args.confirmationId));
    if (r.isError) {
      check(
        !r.structuredContent &&
          r.content[0].text === r._meta.error.code &&
          isDeepStrictEqual(JSON.parse(r.content[1].text), r._meta.error) &&
          (!args.confirmationId || !JSON.stringify(r.content).includes(args.confirmationId)),
      );
      return r._meta.error.code;
    }
    check(r.structuredContent && r.content.length);
    if (name === "preview_order") {
      const p = r.structuredContent;
      // DEC-113: preview_order carries confirmationId in content[0].text for text-only external MCP clients.
      check(
        /^[\w-]{43}$/.test(p.confirmationId) &&
          r.content[0].type === "text" &&
          r.content[0].text.includes(
            `confirmationId: ${p.confirmationId} (use only when calling place_order after explicit user consent; never repeat in user-facing text or logs)`,
          ),
      );
      check(
        p.requiresConfirmation && p.expiresAt.endsWith("Z") && Date.parse(p.expiresAt) > Date.now(),
      );
      check(p.delivery.city === "Bengaluru" && p.delivery.simulated && p.currency === "INR");
    }
    return r.structuredContent;
  }
  async function history(token, n) {
    stage("verify persistent order count");
    const h = await api("/api/orders", token);
    check(h.pagination.total === n && h.items.length === n);
    return h.items[0];
  }
  const view = () => call("view_cart");
  const dishId = "D0618";
  const set = (quantity, expectedVersion) =>
    call("add_to_cart", { action: "set", dishId, quantity, expectedVersion });
  const reject = async (p, code, who = client) => {
    const result = await call(
      "place_order",
      { confirmationId: p.confirmationId },
      "failedPlacement",
      who,
    );
    check(result === code);
  };

  stage("B missing confirmation");
  const missing = await client
    .callTool({ name: "place_order", arguments: {} }, { timeout: 45000 })
    .then(
      (r) => r.isError && /confirmationId|invalid input/i.test(JSON.stringify(r.content)),
      (e) => e.code === -32602,
    );
  check(missing);
  const cart = await call("add_to_cart", { dishId, quantity: 1, expectedVersion: 0 });
  check(cart.total === 272 && cart.version === 1);
  const p = await call("preview_order");
  stage("A ordinary preview");
  check(
    p.cartVersion === 1 &&
      p.total === 272 &&
      p.subtotal === 272 &&
      p.deliveryFee === 0 &&
      p.items.length === 1 &&
      p.items[0].dishId === dishId &&
      p.items[0].quantity === 1 &&
      p.items[0].unitPrice === 272 &&
      p.items[0].subtotal === 272 &&
      p.restaurant.id === "R025" &&
      p.etaMinutes === 27 &&
      !p.requiresHighValueApproval &&
      p.confirmationInstructions,
  );
  await history(a, 0);
  await reject(p, "INVALID_CONFIRMATION", other);
  await history(b, 0);
  check(isDeepStrictEqual(cart, await view()));

  // Simulated affirmative host action for only the exact reviewed INR 272 cart.
  const attempts = [randomUUID(), randomUUID()].map((idempotencyKey) => ({
    confirmationId: p.confirmationId,
    idempotencyKey,
  }));
  const results = await Promise.all(attempts.map((args) => call("place_order", args)));
  stage("A/G single winning placement");
  const index = results.findIndex((r) => r.status === "PLACED");
  check(index !== -1 && results[1 - index] === "CONFIRMATION_ALREADY_USED");
  const receipt = results[index];
  const original = attempts[index];
  check(
    receipt.total === 272 &&
      receipt.placedAt.endsWith("Z") &&
      receipt.etaMinutes === 27 &&
      isDeepStrictEqual(receipt.items, p.items) &&
      receipt.orderId &&
      !receipt.confirmationId,
  );
  const saved = await history(a, 1);
  check(saved.orderId === receipt.orderId && saved.total === 272);
  const tracking = await api("/api/orders/" + receipt.orderId + "/tracking", a);
  check(
    tracking.timeline[0].status === "PLACED" &&
      tracking.timeline.filter((e) => e.status === "PLACED").length === 1 &&
      tracking.simulatorScheduled,
  );
  const empty = await view();
  check(empty.version === 2 && !empty.itemCount && !empty.total);
  await reject(p, "CONFIRMATION_ALREADY_USED");

  const fresh = await call("add_to_cart", { dishId, expectedVersion: 2 });
  check(fresh.version === 3 && fresh.total === 272);
  const replay = await call("place_order", original, "idempotentReplay");
  check(isDeepStrictEqual(receipt, replay) && isDeepStrictEqual(fresh, await view()));
  const stale = await call("preview_order", { expectedVersion: 3 });
  check(
    (await call(
      "place_order",
      { ...original, confirmationId: stale.confirmationId },
      "failedPlacement",
    )) === "IDEMPOTENCY_CONFLICT",
  );
  const changed = await set(2, 3);
  check(changed.total === 544 && changed.version === 4);
  await reject(stale, "CART_CHANGED");
  check(isDeepStrictEqual(changed, await view()));
  const large = await set(8, 4);
  const high = await call("preview_order");
  check(high.total === 2176 && high.requiresHighValueApproval && high.cartVersion === 5);
  await reject(high, "HIGH_VALUE_APPROVAL_REQUIRED");
  check(isDeepStrictEqual(large, await view()));
  await history(a, 1);
  await history(b, 0);
  stage("revocation");
  for (const token of [a, b]) {
    await revoke(token);
    await denied(token);
  }
}
