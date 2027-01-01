import type { AnyBenchmarkCase } from "./runner.js";

export type SuiteLoader = () => Promise<ReadonlyArray<AnyBenchmarkCase>>;

export const SUITES: Readonly<Record<string, SuiteLoader>> = {
  smoke: async () => [(await import("./smoke.js")).smokeCase],
  "smoke-fail": async () => [(await import("./smoke.js")).smokeFailCase],
  "smoke-reject": async () => [(await import("./smoke.js")).smokeRejectCase],
};
