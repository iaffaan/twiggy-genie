import { randomUUID } from "node:crypto";
import { database, type Prisma } from "@twiggy/database";
import {
  isServiceableCityLocation,
  profileResponseSchema,
  type Identity,
  type ProfileUpdate,
  type Evaluation,
} from "@twiggy/shared";
import { readServiceRadiusKm } from "@twiggy/commerce";
import { centres, eligible, usable } from "./tokens.js";
type Tx = Prisma.TransactionClient;
const options = { timeout: 30000, maxWait: 12000 };
async function owner(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT set_config('twiggy.owner',${id},true)`;
}
async function tokenContext(tx: Tx, hash: string) {
  await tx.$queryRaw`SELECT set_config('twiggy.digest',${hash},true)`;
}
function location(city: Evaluation["city"]) {
  const [lat, lng] = centres[city];
  return { lat, lng, city, simulated: true, label: null, text: null };
}
export const store = {
  async issue(input: Evaluation, hash: string, expiresAt: Date) {
    const id = randomUUID();
    await database().$transaction(async (tx) => {
      await owner(tx, id);
      await tokenContext(tx, hash);
      await tx.user.create({ data: { id, kind: "evaluation", expiresAt } });
      await tx.userProfile.create({ data: { ...input, userId: id, complete: true } });
      await tx.address.create({ data: { userId: id, ...location(input.city) } });
      await tx.evaluationToken.create({ data: { userId: id, digest: hash, expiresAt } });
    }, options);
  },
  async registered(subject: string): Promise<Identity | null> {
    return database().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('twiggy.subject',${subject},true)`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${subject},0))`;
      const user = await tx.user.findUnique({ where: { supabaseId: subject } });
      if (user)
        return eligible(user) && user.kind === "registered"
          ? { id: user.id, kind: user.kind }
          : null;
      const id = randomUUID();
      await owner(tx, id);
      await tx.user.create({ data: { id, kind: "registered", supabaseId: subject } });
      await tx.userProfile.create({ data: { userId: id, allergens: [] } });
      return { id, kind: "registered" as const };
    }, options);
  },
  async evaluation(hash: string): Promise<Identity | null> {
    return database().$transaction(async (tx) => {
      await tokenContext(tx, hash);
      const row = await tx.evaluationToken.findUnique({ where: { digest: hash } });
      if (!row || !usable(row)) return null;
      await owner(tx, row.userId);
      const user = await tx.user.findUnique({ where: { id: row.userId } });
      return user && user.kind === "evaluation" && user.expiresAt && eligible(user)
        ? { id: user.id, kind: user.kind }
        : null;
    }, options);
  },
  async revoke(hash: string) {
    await database().$transaction(async (tx) => {
      await tokenContext(tx, hash);
      await tx.evaluationToken.updateMany({
        where: { digest: hash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }, options);
  },
  async profile(who: Identity, patch?: ProfileUpdate) {
    const userId = who.id;
    return database().$transaction(async (tx) => {
      await owner(tx, userId);
      if (patch) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId},1))`;
      const user = await tx.user.findUnique({
        where: { id: userId },
        include: { profile: true, address: true },
      });
      if (!user || user.kind !== who.kind || !eligible(user) || !user.profile) return null;
      let row = user.profile;
      let address = user.address;
      if (patch) {
        const { address: delivery, ...fields } = patch;
        const merged = { ...row, ...fields };
        const city = merged.city;
        if (delivery && !city) return "city";
        if (delivery && city && !isServiceableCityLocation(city, delivery, readServiceRadiusKm())) {
          return "unserviceable";
        }
        if (city && address && !delivery && !address.simulated && address.city !== city)
          return "city";
        const next =
          delivery && city
            ? { ...delivery, city, simulated: false }
            : fields.city && (who.kind === "evaluation" || !address || address.simulated)
              ? location(fields.city)
              : undefined;
        if (next) {
          address = address
            ? await tx.address.update({ where: { userId }, data: next })
            : await tx.address.create({ data: { ...next, userId } });
        }
        const complete = Boolean(
          city &&
          merged.diet &&
          merged.budget &&
          address &&
          (merged.displayName || who.kind === "evaluation"),
        );
        row = await tx.userProfile.update({ where: { userId }, data: { ...fields, complete } });
      }
      const { displayName, city, diet, budget, allergens, complete } = row;
      return profileResponseSchema.parse({
        ...who,
        displayName,
        city,
        diet,
        budget,
        allergens,
        complete,
        address: address && {
          label: address.label,
          text: address.text,
          city: address.city,
          lat: address.lat,
          lng: address.lng,
          simulated: address.simulated,
        },
      });
    }, options);
  },
};
export type Store = typeof store;
