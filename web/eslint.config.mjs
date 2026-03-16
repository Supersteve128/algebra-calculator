import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // ✅ YOUR OVERRIDES (add this)
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      // Option A: totally silence unused vars warnings
      // "@typescript-eslint/no-unused-vars": "off",

      // Option B (recommended): allow underscore “intentionally unused”
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],

      // Keep base rule off (TS rule handles it)
      "no-unused-vars": "off",
    },
  },
]);

export default eslintConfig;
