import { cityCentres, isSupportedCity, type Evaluation, type GeoPoint } from "@twiggy/shared";

export type CoordinateSource = "city_default" | "gps" | "saved";

/** Canonical supported restaurant cities derived strictly from `@twiggy/shared` `cityCentres`. */
export const SUPPORTED_CITIES: readonly Evaluation["city"][] = Object.keys(
  cityCentres,
) as Evaluation["city"][];

export function getCityCenterPoint(city: string | null | undefined): GeoPoint | null {
  if (!city || !isSupportedCity(city)) return null;
  const [lat, lng] = cityCentres[city];
  return { lat, lng };
}

/**
 * Resolves valid delivery coordinates without forcing manual lat/lng typing.
 * Exact GPS or saved coordinates are kept only when matching the chosen city;
 * switching cities always resets to the new city's centre.
 */
export function resolveProfileCoordinates(input: {
  selectedCity: string;
  currentCoords: GeoPoint | null;
  source: CoordinateSource;
}): { point: GeoPoint | null; source: CoordinateSource } {
  const centre = getCityCenterPoint(input.selectedCity);
  if (!centre) return { point: null, source: "city_default" };
  if (input.source === "gps" && input.currentCoords) {
    return { point: input.currentCoords, source: "gps" };
  }
  if (input.source === "saved" && input.currentCoords) {
    return { point: input.currentCoords, source: "saved" };
  }
  return { point: centre, source: "city_default" };
}

/** Switches to a new supported city and clears any prior exact-GPS override. */
export function selectCityLocation(nextCity: string): {
  city: string;
  point: GeoPoint | null;
  source: CoordinateSource;
} {
  return {
    city: nextCity,
    point: getCityCenterPoint(nextCity),
    source: "city_default",
  };
}

export function geolocationErrorMessage(code?: number): string {
  switch (code) {
    case 1:
      return "Location access was denied. Using your selected city center instead.";
    case 2:
      return "Could not detect your location right now. Using your selected city center instead.";
    case 3:
      return "Location request timed out. Using your selected city center instead.";
    default:
      return "Browser location is unavailable. Using your selected city center instead.";
  }
}
