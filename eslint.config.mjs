import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const HEX = "/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/";
const noHex = [
  {
    selector: `Literal[value=${HEX}]`,
    message: "No hex colours in components. Use a token from app/globals.css.",
  },
  {
    selector: `TemplateElement[value.raw=${HEX}]`,
    message: "No hex colours in components. Use a token from app/globals.css.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Rules from docs/UI-GUIDE.md sections 3, 4 and 16.
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "modules/**/*.{ts,tsx}"],
    ignores: ["app/api/**", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Call a typed function in lib/api/ instead." },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/mock", "@/lib/mock/*", "**/lib/mock/**"],
              message: "Screens must not import mock data. Call lib/api/ instead.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...noHex,
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.name=/^(window|globalThis)$/][callee.property.name='fetch']",
          message: "Call a typed function in lib/api/ instead.",
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
