import type { CatalogueTx } from "./verify-database.js";
import type { Catalogue } from "./validate-dataset.js";
import { missing, readCatalogue, verify } from "./verify-database.js";

export async function seed(tx: CatalogueTx, data: Catalogue) {
  const existing = await readCatalogue(tx, data);
  const restaurants = missing(data.restaurants, existing.restaurants);
  const dishes = missing(data.dishes, existing.dishes);
  let insertedRestaurants = 0;
  let insertedDishes = 0;
  if (restaurants.length) {
    console.log("Inserting restaurants");
    insertedRestaurants = (await tx.restaurant.createMany({ data: restaurants })).count;
  }
  for (let i = 0; i < dishes.length; i += 500) {
    insertedDishes += (await tx.dish.createMany({ data: dishes.slice(i, i + 500) })).count;
    console.log("Dishes written in transaction", insertedDishes);
  }
  if (insertedRestaurants !== restaurants.length || insertedDishes !== dishes.length)
    throw new Error("Batch count mismatch");
  await verify(tx, data);
  return {
    restaurants: { inserted: insertedRestaurants, skipped: existing.restaurants.length },
    dishes: { inserted: insertedDishes, skipped: existing.dishes.length },
    updated: 0,
    failed: 0,
  };
}
