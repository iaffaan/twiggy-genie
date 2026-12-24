import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

// End-to-end 8-tool MCP verification against a running backend with SIMULATOR_ENABLED=true.
// Creates exactly 2 synthetic orders (1 DELIVERED, 1 CANCELLED) and revokes temporary tokens.
export async function verifyLifecycle({
  issue,
  connect,
  list,
  timed,
  check,
  stage,
  revoke,
  denied,
}) {
  stage("synthetic lifecycle owners");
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
      !/tg_eval_|challengeId|postgres|prisma|stack|userId|cartId|coordinates|street|nextTransitionAt|description/i.test(
        wire,
      ),
    );
    if (args.confirmationId) check(!wire.includes(args.confirmationId));
    if (r.isError) {
      check(
        !r.structuredContent &&
          r.content[0].text === r._meta.error.code &&
          isDeepStrictEqual(JSON.parse(r.content[1].text), r._meta.error),
      );
      return { isError: true, error: r._meta.error };
    }
    check(r.structuredContent && r.content.length);
    return r.structuredContent;
  }

  async function placeOne() {
    const added = await call("add_to_cart", { dishId: "D0618", quantity: 1 });
    check(added.total === 272 && added.checkoutEligible === true);
    const preview = await call("preview_order");
    check(preview.total === 272 && !preview.requiresHighValueApproval);
    // Simulated affirmative host action for this exact synthetic INR 272 order only.
    const receipt = await call("place_order", {
      confirmationId: preview.confirmationId,
      idempotencyKey: randomUUID(),
    });
    check(receipt.status === "PLACED" && receipt.total === 272 && receipt.orderId);
    return receipt;
  }

  // Scenario A: Complete 8-tool journey through automatic simulator delivery.
  stage("A discovery and menu");
  const found = await call("search_restaurants", {
    maxTotal: 300,
    minSpice: 4,
    maxEta: 30,
  });
  check(found.items.some((r) => r.id === "R025"));
  const menu = await call("get_menu", { restaurantId: "R025", maxTotal: 300, minSpice: 4 });
  check(menu.items.some((d) => d.id === "D0618"));
  await call("add_to_cart", { dishId: "D0618", quantity: 1 });
  const viewed = await call("view_cart");
  check(viewed.total === 272 && viewed.version === 1);
  const previewA = await call("preview_order", { expectedVersion: 1 });
  const receiptA = await call("place_order", {
    confirmationId: previewA.confirmationId,
    idempotencyKey: randomUUID(),
  });
  check(receiptA.status === "PLACED" && receiptA.total === 272 && receiptA.orderId);

  const initialA = await call("track_order", { orderId: receiptA.orderId }, "track_order");
  check(
    initialA.orderId === receiptA.orderId &&
      initialA.status === "PLACED" &&
      initialA.cancellationEligible === true &&
      initialA.simulationAccelerated === true &&
      initialA.etaMinutes === 27 &&
      initialA.total === 272 &&
      isDeepStrictEqual(initialA.items, receiptA.items),
  );

  stage("A poll to DELIVERED");
  const seen = new Set([initialA.status]);
  const deadline = Date.now() + 180000;
  let current = initialA;
  while (current.status !== "DELIVERED" && Date.now() < deadline) {
    await delay(4000);
    current = await call("track_order", { orderId: receiptA.orderId }, "track_order_poll");
    seen.add(current.status);
  }
  check(
    current.status === "DELIVERED" &&
      current.cancellationEligible === false &&
      current.simulatorScheduled === false &&
      isDeepStrictEqual(
        current.timeline.map((e) => e.status),
        ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"],
      ) &&
      isDeepStrictEqual(
        current.timeline.map((e) => e.sequence),
        [1, 2, 3, 4, 5],
      ) &&
      isDeepStrictEqual(current.items, receiptA.items) &&
      current.total === receiptA.total &&
      current.timestamps.deliveredAt?.endsWith("Z"),
  );
  // Late cancellation after DELIVERED must fail cleanly.
  const lateCancel = await call(
    "cancel_order",
    { orderId: receiptA.orderId, reason: "Too late" },
    "cancel_order_rejected",
  );
  check(lateCancel.isError && lateCancel.error.code === "ORDER_ALREADY_DELIVERED");

  // Scenario B & D: Cancel eligible order + concurrent cancel race + replay + terminal check.
  stage("B/D eligible order and concurrent cancel");
  const receiptB = await placeOne();
  const key1 = randomUUID();
  const key2 = randomUUID();
  const reason = "Changed my mind";
  const [c1, c2] = await Promise.all([
    call(
      "cancel_order",
      { orderId: receiptB.orderId, reason, idempotencyKey: key1 },
      "cancel_order_race",
    ),
    call(
      "cancel_order",
      { orderId: receiptB.orderId, reason, idempotencyKey: key2 },
      "cancel_order_race",
    ),
  ]);
  const outcomes = [
    { out: c1, key: key1 },
    { out: c2, key: key2 },
  ];
  const winner = outcomes.find((x) => !x.out.isError);
  const loser = outcomes.find((x) => x.out.isError);
  check(
    winner &&
      loser &&
      winner.out.status === "CANCELLED" &&
      winner.out.simulated === true &&
      winner.out.cancellationReason === reason &&
      ["PLACED", "ACCEPTED"].includes(winner.out.previousStatus) &&
      loser.out.error.code === "ORDER_ALREADY_CANCELLED",
  );
  // Matching keyed replay returns identical result.
  const replayed = await call(
    "cancel_order",
    { orderId: receiptB.orderId, reason, idempotencyKey: winner.key },
    "cancel_order_replay",
  );
  check(isDeepStrictEqual(replayed, winner.out));
  // Changed payload with same key conflicts.
  const conflicted = await call(
    "cancel_order",
    { orderId: receiptB.orderId, reason: "Different reason", idempotencyKey: winner.key },
    "cancel_order_rejected",
  );
  check(conflicted.isError && conflicted.error.code === "IDEMPOTENCY_CONFLICT");
  // Unkeyed repeat fails with ORDER_ALREADY_CANCELLED.
  const unkeyed = await call(
    "cancel_order",
    { orderId: receiptB.orderId },
    "cancel_order_rejected",
  );
  check(unkeyed.isError && unkeyed.error.code === "ORDER_ALREADY_CANCELLED");

  const trackedB = await call("track_order", { orderId: receiptB.orderId }, "track_order");
  check(
    trackedB.status === "CANCELLED" &&
      trackedB.cancellationEligible === false &&
      trackedB.simulatorScheduled === false &&
      trackedB.cancellationReason === reason &&
      trackedB.timeline.at(-1).status === "CANCELLED" &&
      isDeepStrictEqual(trackedB.items, receiptB.items) &&
      trackedB.total === receiptB.total,
  );

  // Scenario C: Cross-user isolation (indistinguishable from unknown order).
  stage("C cross-user isolation");
  const unknownId = randomUUID();
  const foreignTrack = await call(
    "track_order",
    { orderId: receiptA.orderId },
    "track_order",
    other,
  );
  const unknownTrack = await call("track_order", { orderId: unknownId }, "track_order", other);
  check(
    foreignTrack.isError &&
      unknownTrack.isError &&
      foreignTrack.error.code === "ORDER_NOT_FOUND" &&
      isDeepStrictEqual(foreignTrack.error, unknownTrack.error),
  );
  const foreignCancel = await call(
    "cancel_order",
    { orderId: receiptB.orderId },
    "cancel_order_rejected",
    other,
  );
  check(foreignCancel.isError && foreignCancel.error.code === "ORDER_NOT_FOUND");

  // Confirm cancelled order stayed terminal past its original ACCEPTED deadline (default 15s).
  stage("B terminal permanence check");
  const waitMs = Math.max(0, Date.parse(receiptB.placedAt) + 18000 - Date.now());
  if (waitMs > 0) await delay(waitMs);
  const afterWait = await call("track_order", { orderId: receiptB.orderId }, "track_order_poll");
  check(
    afterWait.status === "CANCELLED" &&
      afterWait.timeline.length === trackedB.timeline.length &&
      afterWait.simulatorScheduled === false,
  );

  stage("revocation");
  for (const token of [a, b]) {
    await revoke(token);
    await denied(token);
  }
}
