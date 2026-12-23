import { randomBytes, createHash } from "node:crypto";
import type { Evaluation } from "@twiggy/shared";
export const lifetime = 24 * 60 * 60 * 1000;
export const centres: Record<Evaluation["city"], [number, number]> = {
  Bengaluru: [12.968013, 77.587095],
  Mumbai: [19.058968, 72.878222],
  Delhi: [28.622484, 77.214566],
  Hyderabad: [17.389228, 78.48036],
  Pune: [18.51159, 73.874473],
  Chennai: [13.06893, 80.274672],
};
export const opaque = /^tg_eval_[\w-]{43}$/;
export const jwt = /^[\w-]+\.[\w-]+\.[\w-]+$/;
export function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function newToken() {
  return "tg_eval_" + randomBytes(32).toString("base64url");
}
export function eligible(record: { active: boolean; expiresAt: Date | null }, now = Date.now()) {
  return record.active && (!record.expiresAt || record.expiresAt.getTime() > now);
}
export function usable(token: { revokedAt: Date | null; expiresAt: Date }) {
  return !token.revokedAt && token.expiresAt.getTime() > Date.now();
}
