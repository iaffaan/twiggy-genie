import { randomBytes, createHash } from "node:crypto";
import { cityCentres } from "@twiggy/shared";
export const lifetime = 24 * 60 * 60 * 1000;
export const centres = cityCentres;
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
