import { createHash } from "node:crypto";
import { database, type Prisma } from "@twiggy/database";
import { profileResponseSchema, idempotencyKeySchema, type Identity } from "@twiggy/shared";
import { CartError } from "../cart/validation.js";

export type Tx = Prisma.TransactionClient;
export const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export function seconds(name: string, fallback: number) {
  const n = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(n) || n < 1 || n > 31536000)
    throw new Error("Invalid checkout duration");
  return n;
}
export function locked<T>(
  owner: string,
  work: (tx: Tx) => Promise<T>,
  isolationLevel: "ReadCommitted" | "RepeatableRead" = "ReadCommitted",
) {
  return database().$transaction(
    async (tx) => {
      // Combine owner context and ordered locks (profile=1 before cart=2) into one RTT.
      // Use $executeRaw because pg_advisory_xact_lock returns PostgreSQL `void`.
      await tx.$executeRaw`SELECT set_config('twiggy.owner',${owner},true), pg_advisory_xact_lock(hashtextextended(${owner},1)), pg_advisory_xact_lock(hashtextextended(${owner},2))`;
      return work(tx);
    },
    { timeout: 45000, maxWait: 15000, isolationLevel },
  );
}
export async function current(tx: Tx, who: Identity) {
  const u = await tx.user.findUnique({
    where: { id: who.id },
    include: { profile: true, address: true },
  });
  if (
    !u?.active ||
    u.kind !== who.kind ||
    !u.profile ||
    (u.expiresAt && u.expiresAt.getTime() <= Date.now())
  )
    throw new CartError(404, "IDENTITY_UNAVAILABLE", "Sign in again.");
  const { displayName, city, diet, allergens, budget, complete } = u.profile;
  const a = u.address;
  const profile = profileResponseSchema.parse({
    id: u.id,
    kind: u.kind,
    displayName,
    city,
    diet,
    allergens,
    budget,
    complete,
    address: a && {
      label: a.label,
      text: a.text,
      city: a.city,
      lat: a.lat,
      lng: a.lng,
      simulated: a.simulated,
    },
  });
  return {
    profile,
    subject: u.supabaseId,
    revision: [u.profile.updatedAt.toISOString(), a?.updatedAt.toISOString() ?? null],
  };
}

// Only pass schema-parsed requests here. Zod fixes field order, and exclusions are a set.
export async function replay<T extends Prisma.InputJsonObject>(
  tx: Tx,
  owner: string,
  operation: string,
  key: string | undefined,
  input: object,
  parse: (x: unknown) => T,
  work: () => Promise<T>,
  now: () => Date = () => new Date(),
) {
  if (key === undefined) return work();
  if (!idempotencyKeySchema.safeParse(key).success)
    throw new CartError(400, "INVALID_IDEMPOTENCY_KEY", "Use a single 1-128 character key.");
  const where = { owner, operation, keyHash: digest(key) };
  const fingerprint = digest(
    JSON.stringify(input, (field, v) =>
      field === "excludeAllergens" && Array.isArray(v) ? [...v].sort() : v,
    ),
  );
  const row = await tx.idempotencyRecord.findUnique({ where: { owner_operation_keyHash: where } });
  if (row) {
    if (row.fingerprint !== fingerprint || row.expires <= now())
      throw new CartError(
        409,
        "IDEMPOTENCY_CONFLICT",
        "Key expired or used for another request. Check current state.",
      );
    return parse(row.result);
  }
  const result = await work();
  const created = now();
  await tx.idempotencyRecord.create({
    data: {
      ...where,
      fingerprint,
      result,
      created,
      expires: new Date(created.getTime() + seconds("IDEMPOTENCY_TTL_SECONDS", 86400) * 1000),
    },
  });
  return result;
}
