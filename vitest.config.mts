import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    environment: "jsdom",
    // Some tests rebuild the sample data for every person. A busy computer needs longer than 5 seconds.
    testTimeout: 20_000,
    setupFiles: ["./tests/setup.ts"],
    include: ["{app,components,lib,modules,tests/unit}/**/*.test.{ts,tsx}"],
  },
});
