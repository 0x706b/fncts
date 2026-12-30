import os from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    sourcemap: true,
  },
  test: {
    projects: ["packages/*/vitest.config.ts"],
    fsModuleCache: false,
    maxWorkers: Math.max(1, Math.min(2, os.availableParallelism() - 1)),
    pool: "threads",
  },
});
