import { z } from "zod";
const origin = z.httpUrl().refine((value) => new URL(value).origin === value);
const authority = z
  .string()
  .refine((value) => {
    try {
      return (
        new URL("http://" + value).host === value || new URL("https://" + value).host === value
      );
    } catch {
      return false;
    }
  })
  .refine((value) => !value.includes("*"));
const schema = z.object({
  MCP_ALLOWED_HOSTS: z
    .string()
    .transform((v) => v.split(",").map((s) => s.trim()))
    .pipe(z.array(authority))
    .optional(),
  MCP_ALLOWED_ORIGINS: z
    .string()
    .transform((v) => v.split(",").map((s) => s.trim()))
    .pipe(z.array(origin.refine((s) => !s.includes("*"))))
    .optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.string().regex(/^\d+$/).default("4000").transform(Number).pipe(z.int().min(1).max(65535)),
  TRUST_PROXY: z
    .union([
      z.literal("true").transform(() => true),
      z.literal("false").transform(() => false),
      z
        .string()
        .regex(/^[1-9]\d?$/)
        .transform(Number)
        .pipe(z.int().min(1).max(10)),
    ])
    .default(false),
  WEB_ORIGIN: origin.default("http://localhost:3000"),
});
export type Config = z.infer<typeof schema>;
export function parseEnv(env: NodeJS.ProcessEnv) {
  return schema.parse(env);
}
