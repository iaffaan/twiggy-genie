import { readFileSync } from "node:fs";
import { z } from "zod";
const original = z.string().refine((v) => v.trim().length > 0 && !v.includes("\0"));
const restaurantId = z.string().regex(/^R\d{3}$/);
const rating = z.number().min(0).max(5);
export const restaurantSchema = z.strictObject({
  id: restaurantId,
  name: original,
  city: original,
  cuisine: original,
  description: original,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating,
  open_hours: original,
  is_open: z.boolean(),
  price_band: z.int().min(1).max(4),
});
export const dishSchema = z.strictObject({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: restaurantId,
  name: original,
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.int().min(0).max(5),
  allergens: z.array(original),
  price: z.int32().nonnegative(),
  prep_minutes: z.int32().positive(),
  rating,
});
export type Catalogue = {
  restaurants: z.infer<typeof restaurantSchema>[];
  dishes: z.infer<typeof dishSchema>[];
};

export function validateDataset(restaurants: unknown, dishes: unknown): Catalogue {
  const r = z.array(restaurantSchema).parse(restaurants);
  const d = z.array(dishSchema).parse(dishes);
  const ids = new Set(r.map((row) => row.id));
  if (ids.size !== r.length || new Set(d.map((row) => row.id)).size !== d.length)
    throw new Error("Duplicate ID");
  if (d.some((row) => !ids.has(row.restaurant_id))) throw new Error("Missing restaurant");
  return { restaurants: r, dishes: d };
}
function counts(values: string[]) {
  const map = new Map<string, number>();
  for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
  return Object.fromEntries([...map].sort());
}
export function summarize({ restaurants: r, dishes: d }: Catalogue) {
  const menus = Object.values(counts(d.map((x) => x.restaurant_id)));
  return {
    restaurants: r.length,
    dishes: d.length,
    cities: counts(r.map((x) => x.city)),
    menus: counts(menus.map(String)),
    diets: counts(d.map((x) => x.veg_type)),
    jain: d.filter((x) => x.jain_friendly).length,
    closed: r.filter((x) => !x.is_open).length,
    zero: d.filter((x) => x.spice_level === 0).length,
    suspicious: r.filter(
      (x) => x.description !== x.cuisine + " favourites in " + x.city + ", cooked fresh.",
    ).length,
    allergens: counts(d.flatMap((x) => x.allergens)),
    empty: d.filter((x) => !x.allergens.length).length,
    repeatedPairs: Object.values(counts(d.map((x) => x.restaurant_id + x.name))).filter(
      (n) => n > 1,
    ).length,
  };
}
export function checkSnapshot(data: Catalogue) {
  const stats = summarize(data);
  const expected: typeof stats = {
    restaurants: 120,
    dishes: 3000,
    cities: { Bengaluru: 20, Chennai: 20, Delhi: 20, Hyderabad: 20, Mumbai: 20, Pune: 20 },
    menus: { 25: 120 },
    diets: { egg: 193, nonveg: 775, veg: 2032 },
    jain: 768,
    closed: 9,
    zero: 430,
    suspicious: 8,
    allergens: {
      dairy: 860,
      egg: 255,
      gluten: 732,
      peanut: 372,
      shellfish: 191,
      soy: 375,
      tree_nut: 348,
    },
    empty: 875,
    repeatedPairs: 739,
  };
  const observed = new Map(Object.entries(stats));
  for (const [key, value] of Object.entries(expected)) {
    const actual = observed.get(key);
    if (JSON.stringify(actual) !== JSON.stringify(value)) {
      console.error("Snapshot mismatch", key, "expected", value, "actual", actual);
      throw new Error("Snapshot mismatch");
    }
  }
  for (const rows of [data.restaurants, data.dishes]) {
    const ids = rows.map((x) => x.id).sort();
    const dish = rows === data.dishes;
    if (ids.some((id, i) => id !== (dish ? "D" : "R") + String(i + 1).padStart(dish ? 4 : 3, "0")))
      throw new Error("Unexpected IDs");
  }
  return stats;
}
export function loadDataset() {
  const read = (name: string): unknown =>
    JSON.parse(
      readFileSync(new URL("../../../data/" + name + ".json", import.meta.url), "utf8").replace(
        /^\uFEFF/,
        "",
      ),
    );
  const data = validateDataset(read("restaurants"), read("dishes"));
  console.log(checkSnapshot(data));
  return data;
}
