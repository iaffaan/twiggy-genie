import { randomUUID } from "node:crypto";
import { deepStrictEqual } from "node:assert";
import { expectedDishes } from "../tests/expected-dishes.ts";
import { loadDataset } from "../packages/database/src/validate-dataset.ts";

export async function verifyCommerce({
  issue,
  revoke,
  denied,
  connect,
  list,
  timed,
  check,
  stage,
}) {
  stage("independent dataset comparison");
  const expected = expectedDishes(loadDataset());
  deepStrictEqual(
    expected.map((d) => [d.id, d.estimatedTotal, d.etaMinutes]),
    [
      ["D0618", 272, 27],
      ["D1815", 272, 27],
      ["D2114", 272, 19],
      ["D2421", 286, 24],
    ],
  );
  stage("first evaluation user");
  const a = await issue();
  const client = await connect(a, "auto", "modernConnect");
  await list(client, "list");
  async function call(name, args = {}, code, who = client, label = name) {
    stage(code ?? name);
    const result = await timed(label, () =>
      who.callTool({ name, arguments: args }, { timeout: 45000 }),
    );
    const value = code ? result._meta : result.structuredContent;
    check(
      value &&
        result.content.length &&
        !/description|userId|address|tg_eval_|stack|prisma/i.test(JSON.stringify(result)),
    );
    if (code) {
      check(result.isError && value.error.code === code && !result.structuredContent);
      deepStrictEqual(JSON.parse(result.content[1].text), value.error);
      return value.error.details;
    }
    check(!result.isError);
    return value;
  }
  const constraints = { maxTotal: 300, minSpice: 4, maxEta: 30 };
  const query = () => call("search_restaurants", constraints);
  const page = await query();
  check(!page.pagination.hasNextPage && page.pagination.total === expected.length);
  deepStrictEqual(
    page.items.map((r) => r.representative.id),
    expected.map((d) => d.id),
  );
  const actual = [];
  for (const r of page.items) {
    check(r.isOpen && r.orderable && r.matchingDishes === 1);
    const menu = await call("get_menu", { restaurantId: r.id, ...constraints });
    check(menu.restaurant.isOpen && !menu.pagination.hasNextPage && menu.items.length === 1);
    for (const d of menu.items) {
      check(
        d.restaurantId === r.id &&
          d.isOpen &&
          d.orderable &&
          d.vegType === "veg" &&
          !d.allergens.includes("peanut") &&
          d.estimatedTotal <= 300 &&
          d.spiceLevel >= 4 &&
          d.etaMinutes <= 30,
      );
      actual.push([d.id, d.restaurantId, d.estimatedTotal, d.etaMinutes]);
    }
  }
  deepStrictEqual(
    actual,
    expected.map((d) => [d.id, d.restaurantId, d.estimatedTotal, d.etaMinutes]),
  );
  for (let i = 0; i < 2; i++) deepStrictEqual(await query(), page);

  const edit = (args, code) =>
    call("add_to_cart", args, code, client, code ? "rejectedEdit" : "add_to_cart");
  const view = () => call("view_cart");
  const dishId = "D0618";
  const add = { dishId, quantity: 1, expectedVersion: 0, idempotencyKey: randomUUID() };
  const first = await edit(add);
  check(first.version === 1 && first.total === 272 && first.explicitBudget === null);
  deepStrictEqual(await view(), first);
  deepStrictEqual(await call("add_to_cart", add, undefined, client, "replay"), first);
  await edit({ ...add, quantity: 2 }, "IDEMPOTENCY_CONFLICT");
  const two = await edit({ action: "set", dishId, quantity: 2, expectedVersion: 1 });
  check(
    two.total === 544 &&
      two.items[0].quantity === 2 &&
      two.exceedsDefaultBudget &&
      two.version === 2,
  );
  const swapped = await edit({
    action: "replace",
    dishId,
    replacementDishId: "D0602",
    quantity: 1,
    expectedVersion: 2,
  });
  check(swapped.version === 3 && swapped.total === 544);
  deepStrictEqual(
    swapped.items.map((i) => [i.dishId, i.quantity]),
    [
      ["D0602", 1],
      ["D0618", 1],
    ],
  );
  deepStrictEqual(await edit({ dishId: "D1815" }, "CART_RESTAURANT_CONFLICT"), {
    currentRestaurantId: "R025",
    requestedRestaurantId: "R073",
  });
  await edit({ dishId: "D0010" }, "ALLERGEN_CONFLICT");
  await edit({ dishId: "D0610" }, "DIET_RESTRICTED");
  deepStrictEqual(await view(), swapped);
  stage("second evaluation user");
  const b = await issue();
  const second = await connect(b, "legacy", "legacyConnect");
  await list(second, "legacyList");
  const other = (name, args, code) => call(name, args, code, second, "secondUser");
  check((await other("view_cart")).itemCount === 0);
  const capped = await other("add_to_cart", {
    dishId,
    maxTotal: 300,
    idempotencyKey: add.idempotencyKey,
  });
  check(capped.version === 1 && capped.explicitBudget === 300);
  deepStrictEqual(
    await other("add_to_cart", { action: "set", dishId, quantity: 2 }, "EXPLICIT_BUDGET_EXCEEDED"),
    { explicitBudget: 300, proposedTotal: 544 },
  );
  deepStrictEqual(await other("view_cart"), capped);
  deepStrictEqual(await view(), swapped);
  await other("add_to_cart", { action: "clear" });
  check((await other("view_cart")).itemCount === 0);
  await edit({ action: "clear", expectedVersion: 3 });
  const empty = await view();
  check(
    empty.itemCount === 0 && empty.version === 4 && !empty.checkoutEligible && empty.total === 0,
  );
  stage("independent revocation");
  for (const token of [a, b]) {
    await revoke(token);
    await denied(token);
  }
}
