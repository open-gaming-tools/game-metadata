import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "html"],
      thresholds: { lines: 90, branches: 85 },
    },
    projects: [
      { extends: true, test: { name: "unit", include: ["test/*.test.ts"] } },
      // The packed package, once `pnpm build` has built it.
      { extends: true, test: { name: "package", include: ["test/package/*.test.ts"] } },
    ],
  },
});
