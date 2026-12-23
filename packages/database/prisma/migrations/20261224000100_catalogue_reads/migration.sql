BEGIN;
GRANT SELECT (id, name, city, cuisine, rating, lat, lng, is_open, open_hours)
ON twiggy.restaurants TO twiggy_runtime;
GRANT SELECT (id, restaurant_id, name, price, rating, prep_minutes, spice_level, veg_type, jain_friendly, allergens)
ON twiggy.dishes TO twiggy_runtime;

CREATE POLICY local_restaurants ON twiggy.restaurants FOR SELECT TO twiggy_runtime
USING (city IN (
  SELECT p.city FROM twiggy.user_profiles p JOIN twiggy.users u ON u.id = p."userId"
  WHERE u.id::text = current_setting('twiggy.owner', true) AND u.active
    AND (u."expiresAt" IS NULL OR u."expiresAt" > now())
));
CREATE POLICY local_dishes ON twiggy.dishes FOR SELECT TO twiggy_runtime
USING (restaurant_id IN (SELECT r.id FROM twiggy.restaurants r));
COMMIT;
