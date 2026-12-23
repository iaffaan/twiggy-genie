import { z } from "zod";
export const cities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export const preferences = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Preference = (typeof preferences)[number];
export const allergens = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;
const aliases = new Map(
  Object.entries({
    peanuts: "peanut",
    groundnut: "peanut",
    groundnuts: "peanut",
    milk: "dairy",
    eggs: "egg",
    tree_nuts: "tree_nut",
  }),
);
export const allergy = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .transform((value) => {
    const key = value.toLowerCase().replace(/[\s-]+/g, "_");
    return aliases.get(key) ?? key;
  })
  .pipe(z.enum(allergens));
const fields = {
  city: z.enum(cities),
  diet: z.enum(preferences),
  allergens: z
    .array(allergy)
    .max(32)
    .transform((values) => [...new Set(values)]),
  budget: z.int().min(1).max(1000000),
};
export const evaluationSchema = z.strictObject({ ...fields, budget: fields.budget.default(500) });
const line = z
  .string()
  .trim()
  .min(1)
  .refine((v) => Array.from(v).every((c) => c.charCodeAt(0) >= 32));
export const addressSchema = z.strictObject({
  label: line.max(40),
  text: line.max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export const profileSchema = z.strictObject({
  ...fields,
  displayName: line.max(80),
  address: addressSchema,
});
export const patchSchema = profileSchema.partial().refine((v) => Object.keys(v).length > 0);
export const loginSchema = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});
export const signupSchema = loginSchema.extend({ password: z.string().min(8).max(256) });
export const identitySchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum(["registered", "evaluation"]),
});
export const profileResponseSchema = z.strictObject({
  ...identitySchema.shape,
  displayName: line.max(80).nullable(),
  city: fields.city.nullable(),
  diet: fields.diet.nullable(),
  budget: fields.budget.nullable(),
  allergens: fields.allergens,
  complete: z.boolean(),
  address: z
    .strictObject({
      label: line.nullable(),
      text: line.nullable(),
      city: fields.city,
      lat: addressSchema.shape.lat,
      lng: addressSchema.shape.lng,
      simulated: z.boolean(),
    })
    .nullable(),
});
export type Profile = z.infer<typeof profileResponseSchema>;
export type ProfileUpdate = z.infer<typeof patchSchema>;
export type Identity = z.infer<typeof identitySchema>;
export type Evaluation = z.infer<typeof evaluationSchema>;
export type Credentials = z.infer<typeof loginSchema>;
