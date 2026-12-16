import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Server code must never reach the browser API client (tech-design §1.1): it
 * reads localStorage and the public base URL, and would send a signed-in
 * visitor's token from a cached public page. Server code reads through
 * `@/lib/server/api` instead.
 *
 * A module counts as server code unless it starts with "use client". The rule
 * covers the app router (pages, layouts, route handlers, metadata routes) and
 * fe1's server modules; client islands are unaffected.
 */
const BROWSER_API_MODULES = /^(@\/lib\/api\/(client|endpoints)|(\.\.?\/)+(lib\/)?api\/(client|endpoints))$/;

const serverBoundary = {
  rules: {
    "no-browser-api": {
      meta: {
        type: "problem",
        schema: [],
        messages: {
          browserApi:
            "Server code must not import {{source}} (browser API client). Use serverGet/getListing/getPlace from @/lib/server/api.",
        },
      },
      create(context) {
        const isClientModule = context.sourceCode.ast.body.some(
          (node) => node.type === "ExpressionStatement" && node.directive === "use client",
        );
        if (isClientModule) return {};
        const check = (node, source) => {
          if (typeof source === "string" && BROWSER_API_MODULES.test(source)) {
            context.report({ node, messageId: "browserApi", data: { source } });
          }
        };
        return {
          ImportDeclaration: (node) => check(node, node.source.value),
          ExportNamedDeclaration: (node) => node.source && check(node, node.source.value),
          ExportAllDeclaration: (node) => check(node, node.source.value),
          ImportExpression: (node) => node.source.type === "Literal" && check(node, node.source.value),
        };
      },
    },
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: [
      "src/app/**/*.{ts,tsx}",
      "src/lib/server/**/*.ts",
      "src/lib/seo/**/*.ts",
      "src/proxy.ts",
      "src/components/seo/**/*.{ts,tsx}",
      "src/components/landing/**/*.{ts,tsx}",
      "src/components/city/**/*.{ts,tsx}",
    ],
    plugins: { "nivas-server": serverBoundary },
    rules: { "nivas-server/no-browser-api": "error" },
  },
  // FE1-07: <JsonLd> is the one place allowed to set inner HTML; its
  // serialiser escapes "<", so nothing else may (tech-design §4.1).
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/seo/json-ld.tsx"],
    rules: { "react/no-danger": "error" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
