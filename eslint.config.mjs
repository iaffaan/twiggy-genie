import js from "@eslint/js";
import ts from "typescript-eslint";
import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
export default defineConfig([
  {
    ignores: [
      ".github/modernize/.runtime/**",
      "**/dist/**",
      "**/.next/**",
      "**/next-env.d.ts",
      "coverage/**",
      "data/**",
      "packages/database/src/generated/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  { files: ["**/*.ts", "**/*.tsx"], extends: [ts.configs.recommended] },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    plugins: { "@next/next": next, "react-hooks": hooks },
    settings: { next: { rootDir: "apps/web/" } },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs["core-web-vitals"].rules,
      ...hooks.configs.recommended.rules,
    },
  },
]);
