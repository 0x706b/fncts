import { tagIds } from "@fncts/config/vite-tag-ids";
import { aliases } from "@fncts/config/vitest-aliases";
import tsplus from "vite-plugin-tsplus";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tsplus({ tsconfig: "../../tsconfig.vitest.json" }), tagIds({ tsconfig: "../../tsconfig.vitest.json" })],
  resolve: {
    alias: aliases,
  },
  test: {
    fsModuleCache: false,
    include: ["build/test/**/*.test.js"],
  },
});
