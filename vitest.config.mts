import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Resolves the "@/*" alias from tsconfig natively, so tests import modules
    // exactly the way the application does rather than through relative paths.
    // (vite-tsconfig-paths is no longer needed for this.)
    tsconfigPaths: true,
    alias: {
      // Server modules start with `import "server-only"`, which throws outside
      // a React Server Components build. Next's own empty variant lets tests
      // import them; the build still enforces the boundary.
      "server-only": "next/dist/compiled/server-only/empty.js",
    },
  },
  test: {
    // Node, not jsdom: what is tested here is pure logic — URL round-tripping,
    // error mapping, formatting. Rendering tests would need a DOM and would
    // mostly end up testing shadcn.
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
