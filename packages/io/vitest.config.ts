import { aliases } from "@fncts/config/vitest-aliases";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: aliases,
  },
  test: {
    include: ["build/test/**/*.test.js"],
  },
});
