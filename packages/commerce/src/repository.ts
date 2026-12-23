import { database } from "@twiggy/database";
import type { Search } from "@twiggy/shared";
import type { restrictions, Item, Point } from "./policy.js";
export type Candidate = Point & {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  is_open: boolean;
  open_hours: string;
  rating: number;
  dishes: (Item & { id: string; name: string; rating: number })[];
};
export type Criteria = {
  owner: string;
  city: string;
  q: Search;
  rules: ReturnType<typeof restrictions>;
};
export type Reader = (criteria: Criteria) => Promise<Candidate[]>;
export const read: Reader = async ({ owner, city, q, rules }) =>
  database().$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('twiggy.owner',${owner},true)`;
      return tx.restaurant.findMany({
        where: {
          city,
          id: q.restaurantId,
          is_open: q.openOnly ? true : undefined,
          rating: { gte: q.minRestaurantRating },
        },
        select: {
          id: true,
          name: true,
          city: true,
          cuisine: true,
          rating: true,
          lat: true,
          lng: true,
          is_open: true,
          open_hours: true,
          dishes: {
            where: {
              id: q.dishId,
              veg_type: { in: rules.categories },
              jain_friendly: rules.jain ? true : undefined,
              price: {
                gte: Math.min(q.minPrice ?? 0, 2147483647),
                lte: Math.min(q.maxPrice ?? Infinity, rules.budget, 2147483647),
              },
              spice_level: { gte: q.minSpice, lte: q.maxSpice },
              rating: { gte: q.minDishRating },
              NOT: rules.excluded.size
                ? { allergens: { hasSome: [...rules.excluded] } }
                : undefined,
            },
            select: {
              id: true,
              name: true,
              rating: true,
              price: true,
              prep_minutes: true,
              spice_level: true,
              veg_type: true,
              jain_friendly: true,
              allergens: true,
            },
          },
        },
      });
    },
    { timeout: 20000 },
  );
