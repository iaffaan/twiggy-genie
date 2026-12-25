import type { Evaluation } from "./identity.js";

export type GeoPoint = { lat: number; lng: number };

// Reference city centres derived from v1 data/restaurants.json (mean of 20 restaurants per city).
export const cityCentres: Readonly<Record<Evaluation["city"], readonly [number, number]>> = {
  Bengaluru: [12.968013, 77.587095],
  Mumbai: [19.058968, 72.878222],
  Delhi: [28.622484, 77.214566],
  Hyderabad: [17.389228, 78.48036],
  Pune: [18.51159, 73.874473],
  Chennai: [13.06893, 80.274672],
};

// Dataset max distance from centre is 12.23 km (Chennai); min inter-city centre distance is 121.3 km (Mumbai–Pune).
export const DEFAULT_CITY_SERVICE_RADIUS_KM = 50;

export function isValidCoordinates(point: GeoPoint): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180
  );
}

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  if (!isValidCoordinates(a) || !isValidCoordinates(b)) {
    throw new RangeError("Invalid coordinates");
  }
  const rad = Math.PI / 180;
  const dLon = (b.lng - a.lng) % 360;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((dLon * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function isSupportedCity(city: string): city is Evaluation["city"] {
  return Object.prototype.hasOwnProperty.call(cityCentres, city);
}

export function isServiceableCityLocation(
  city: string | null | undefined,
  point: GeoPoint | null | undefined,
  maxRadiusKm = DEFAULT_CITY_SERVICE_RADIUS_KM,
): boolean {
  if (!city || !point || !isSupportedCity(city) || !isValidCoordinates(point)) return false;
  const [lat, lng] = cityCentres[city];
  return haversineDistanceKm({ lat, lng }, point) <= maxRadiusKm;
}
