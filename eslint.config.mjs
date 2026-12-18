import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const baseConfigs = [...nextVitals, ...nextTs];
const reactHooksPlugin = baseConfigs.find(
  (config) => config.plugins?.["react-hooks"]
)?.plugins["react-hooks"];

const eslintConfig = defineConfig([
  ...baseConfigs,
  globalIgnores([
    "node_modules/**",
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".workbuddy-ai/**",
  ]),
  {
    // Flat config requires the plugin to be declared in the same object that
    // configures its rules.
    plugins: reactHooksPlugin ? { "react-hooks": reactHooksPlugin } : {},
    rules: {
      // Pre-existing patterns (reset state on prop change, DOM scroll
      // mutation via refs) are intentional; keep them visible as warnings
      // instead of blocking lint.
      "react-hooks/set-state-in-effect": "error",
      "react-hooks/immutability": "error",
    },
  },
]);

export default eslintConfig;
