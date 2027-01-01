import type { AnyBenchmarkCase } from "./runner.js";

export type SuiteLoader = () => Promise<ReadonlyArray<AnyBenchmarkCase>>;

export const SUITES: Readonly<Record<string, SuiteLoader>> = {
  channel: async () => {
    // Initialize IOEnv before the generated Channel imports enter the consoleWith cycle.
    await import("@fncts/io/IO/api/consoleWith");
    return (await import("./channel.js")).channelCases;
  },
  smoke: async () => [(await import("./smoke.js")).smokeCase],
  "smoke-fail": async () => [(await import("./smoke.js")).smokeFailCase],
  "smoke-reject": async () => [(await import("./smoke.js")).smokeRejectCase],
};
