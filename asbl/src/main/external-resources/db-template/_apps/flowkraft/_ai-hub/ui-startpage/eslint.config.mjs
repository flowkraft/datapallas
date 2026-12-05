// ESLint flat config of the Agora app (Next.js 16, ESLint 9), the shape `create-next-app` generates: the Next.js rules plus the
// TypeScript ones. Problems are only reported (Argus shows them, argus/README.md), never fixed or enforced.
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", ".build/**", "out/**", "build/**", "next-env.d.ts"]),
]);
