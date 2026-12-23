import { z } from "zod";
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.string().regex(/^\d+$/).default("4000").transform(Number).pipe(z.int().min(1).max(65535)),
  WEB_ORIGIN: z
    .httpUrl()
    .refine((value) => new URL(value).origin === value)
    .default("http://localhost:3000"),
});
export type Config = z.infer<typeof schema>;
export function parseEnv(env: NodeJS.ProcessEnv) {
  return schema.parse(env);
}
