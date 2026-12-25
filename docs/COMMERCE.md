# Personalized catalogue

## Request path

```mermaid
flowchart TD
  REST[Authenticated Express GET] --> Owner[Verified application owner]
  Owner --> Profile[Read current profile and address]
  Profile --> Service[Commerce search]
  Service --> Rules[Validate query and intersect restrictions]
  Rules --> PG[Prisma city and dish filters under RLS]
  PG --> Eligibility[Check each dish with distance, ETA and price]
  Eligibility --> Group[Project eligible items or aggregate by restaurant]
  Group --> Sort[Stable sort then page]
  Sort --> JSON[Validate allowlisted response]
```

The private @twiggy/commerce workspace accepts a trusted, server-resolved profile and untrusted filters. The HTTP adapter uses the [registered cookie or evaluation bearer](AUTHENTICATION.md). The MCP adapter verifies the principal and reloads their profile before calling the same catalogue service. Never use a caller-supplied profile, city override, owner ID or model output to grant access. Search does not reserve items or authorize purchases.

## GET routes under /api

| Route | Result |
| --- | --- |
| /restaurants | Page of restaurants with at least one matching dish |
| /restaurants/:id | One matching restaurant summary, including closed information by default |
| /restaurants/:id/menu | Restaurant header and dish page, even when the filtered menu is empty |
| /dishes | Dish page across the delivery city |
| /dishes/:id | Matching dish by original ID |
| /cuisines | Alphabetical page of distinct cuisines with matching restaurants |

Examples for an authenticated client

```http
GET /api/restaurants?cuisine=south%20indian&minRating=4&maxTotal=500
GET /api/restaurants/R001/menu?q=rava%20upma&sort=price_asc
GET /api/dishes?diet=veg&excludeAllergens=peanuts,milk&minSpice=0&maxSpice=2&maxEta=30
GET /api/dishes?maxPrice=1
```

The last query with a complete profile returns HTTP 200 for the supplied snapshot.

```json
{"items":[],"pagination":{"page":1,"limit":20,"total":0,"totalPages":0,"hasNextPage":false}}
```

See [shared schemas](../packages/shared/src/commerce.ts) for all fields. Dish rows include restaurant identity, availability, ratings, category, Jain flag, listed allergens, spice, preparation minutes and a single-item estimate. Restaurant rows summarize matchingDishes, cheapestPrice, cheapestTotal and fastest qualifying etaMinutes. Fastest and cheapest may be different dishes. Menus include restaurant.isOpen even when empty. IDs distinguish repeated names. No free-form descriptions, owner data or delivery coordinates are returned. Render names as untrusted text.

## Query reference

| Parameter | Meaning |
| --- | --- |
| q | Case-insensitive name substring or exact original ID for restaurants and dishes. Menus search dishes. Cuisines search cuisine text. Whitespace is collapsed. |
| restaurantId, dishId | Exact R plus three digits or D plus four digits. Path conflicts are rejected. |
| restaurantName, cuisine | Case-insensitive substring filters |
| city | Optional case-insensitive match to the selected delivery city. No cross-city fallback. |
| minRating | Restaurant rating for restaurant and cuisine searches, dish rating for dishes and menus |
| minRestaurantRating, minDishRating | Additional minimums from 0 to 5 |
| minPrice, maxPrice | Integer INR per item |
| maxTotal | Hard integer INR cap including delivery. Replaces the saved default budget for this search only. maxPrice alone retains the default total cap. |
| diet, jainFriendly | Narrow the saved diet. true adds Jain requirements. false cannot weaken them. |
| excludeAllergens | Comma-separated names or repeated individual values |
| minSpice, maxSpice | Inclusive integers from 0 to 5 |
| maxEta, maxDistance | Inclusive whole minutes and full-precision kilometres |
| openOnly | true by default except restaurant detail and menu. false permits closed information with orderable false. |
| sort | relevance (default), price_asc, price_desc, rating_desc, eta_asc or distance_asc. Cuisines always use alphabetical order. |
| page, limit | One-based page up to 1,000,000 and page size 1–50. Defaults 1 and 20. |

Exact names rank ahead of prefixes then substrings for relevance. Restaurant price sorting uses the cheapest matching item. All ties use ascending original ID. Pagination follows all checks and aggregation, including the total count. A stable snapshot is assumed between calls.

## Safety and estimates

| Profile or request | Allowed categories |
| --- | --- |
| veg | veg |
| jain | veg with jain_friendly |
| eggetarian | veg and egg |
| nonveg | veg, egg and nonveg |

Intersect both diets. Union profile and request allergens using the [shared aliases](AUTHENTICATION.md), including milk, groundnut, peanuts, eggs and tree nuts. Reject unknown exclusions. An empty list cannot guarantee freedom from cross-contamination. Every applicable predicate must pass for one dish. A menu may display a closed restaurant's items only as information. is_open alone determines availability. open_hours is displayed unchanged, including overnight hours. The spice labels no spice, very mild, mild, medium, spicy and very spicy for 0–5 are assumptions. No language parsing occurs.

Haversine uses radians, radius 6,371 km and clamps the intermediate value to [0,1]. Straight-line distance approximates travel. The profile supplies coordinates including the versioned evaluation reference points. Travel minutes equal ceil(distanceKm / speedKmh × 60). Add prep_minutes for ETA. At the default 20 km/h, 4 km and 10 preparation minutes produce 12 travel minutes and 22 total. Compare unrounded distances. The same estimate function could later take the slowest preparation time for a single kitchen.

The service factory accepts a trusted policy with speedKmh and feePerStartedKm. The default fee is zero. An optional integer rate charges each started kilometre once. Whole-rupee checked arithmetic calculates subtotal as unit price times quantity, then adds delivery once. Search uses quantity one. No other charges. Limits are inclusive.

## Errors and boundaries

Strict inputs reject unexpected keys, repeated scalar parameters, contradictory ranges and unsupported exclusions with 400. Missing or invalid auth gives 401, disallowed browser origin 403, absent or inaccessible detail 404, missing profile constraints or a different requested city 422 and unexpected errors a generic 500. Responses use the existing error.code and error.message envelope.

The [read migration](../packages/database/prisma/migrations/20261224000100_catalogue_reads/migration.sql) grants column SELECT only. Restaurant visibility follows an active owner's saved city and dishes inherit that scope. The repository sets owner only inside a transaction. Existing city/open/cuisine and restaurant/category/price indexes support selection. Prisma uses a nested selection, avoiding an application query per restaurant. Text matching, final checks and sorting operate on city candidates (currently at most 500 dishes). Reconsider query plans and pagination cost at larger scale. See [verification](TESTING.md).

Phase 5A extends `@twiggy/commerce` with [persistent cart management](CART.md) under `packages/commerce/src/cart/`, reusing `compatible()`, `distance()`, `estimate()` and `price()` from `policy.ts`. Search-oriented budget filtering remains separate from cart soft default-budget warnings and hard explicit-budget caps.

## MCP discovery and menu · P6B1-001

The [MCP contract](MCP.md#phase-6b-1-operator-contract) uses the existing catalogue service. Its internal discovery resource adds dishName substring matching before eligibility and aggregation. The REST routes retain their strict query sets. Each example comes from that restaurant's qualifying dishes, sorted conceptually by minimum price then ID. A restaurant's fastest matching ETA can differ from the example ETA. Ask get_menu with q for a specific dish name, repeat relevant filters and follow pagination. Restaurant and menu limits apply to one serving, including the delivery fee for maxTotal. There is no automatic transfer of search filters to cart state. `P6B1-002` verified `catalogueLabel` drops `0` of `120` restaurants, `0` cuisines and `0` of `3,000` dishes on the original dataset.

## City delivery serviceability · P6B2C-002

`packages/shared/src/location.ts` provides the shared `cityCentres` reference points (reused by `auth/tokens.ts`), `DEFAULT_CITY_SERVICE_RADIUS_KM = 50` (configurable via `MAX_SERVICE_RADIUS_KM` `1..200`), and `isServiceableCityLocation()`. Grounded in v1 `data/restaurants.json` (max distance from city centre: `12.23 km` Chennai; min inter-city gap: `121.3 km` Mumbai–Pune). Profile updates (`PATCH /api/profile`), `catalogue()`, cart mutations (`add`/`set`/`replace`), and checkout `preview`/`place` fail closed with `422 DELIVERY_LOCATION_UNSERVICEABLE` for mismatched/out-of-area coordinates while keeping profile recovery and stale cart `remove`/`clear` allowed (`DEC-089`). Future Phase 8 can add map-based address selection and optional geolocation.
