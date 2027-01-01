import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { BENCHMARK_SETTINGS, type BenchmarkReport, defineCase, runSuite, SuiteFailureError } from "../src/runner.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAIN_PATH = path.resolve(__dirname, "../build/esm/main.js");

function runCli(...args: ReadonlyArray<string>): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [MAIN_PATH, ...args], {
    encoding: "utf8",
  });
}

function assertValidReport(report: BenchmarkReport, expectedSuite: string): void {
  expect(report.suite).toBe(expectedSuite);
  expect(report.runtime.node).toBe(process.version);
  expect(report.runtime.platform).toBe(process.platform);
  expect(report.runtime.arch).toBe(process.arch);
  expect(report.settings).toEqual(BENCHMARK_SETTINGS);
  expect(Array.isArray(report.cases)).toBe(true);
  expect(report.cases.length).toBeGreaterThan(0);
  for (const item of report.cases) {
    expect(typeof item.name).toBe("string");
    expect(item.name.length).toBeGreaterThan(0);
    expect(typeof item.params).toBe("object");
    expect(item.params).not.toBeNull();
    expect(Number.isInteger(item.samples) && item.samples > 0).toBe(true);
    expect(Number.isFinite(item.medianMs) && item.medianMs > 0).toBe(true);
    expect(Number.isFinite(item.opsPerSecond) && item.opsPerSecond > 0).toBe(true);
  }
}

describe("benchmark runner", () => {
  it("passes a successful undefined result to the validation hook", async () => {
    let checkCalls                     = 0;
    const seenValues: Array<undefined> = [];

    const report = await runSuite("undefined-result", [
      defineCase<undefined>({
        name: "returns-undefined",
        params: { boundaries: 1, returnsUndefined: true },
        run() {
          return new Promise((resolve) => {
            setImmediate(() => {
              resolve(undefined);
            });
          });
        },
        check(value) {
          checkCalls += 1;
          seenValues.push(value);
          expect(value).toBeUndefined();
        },
      }),
    ]);

    expect(checkCalls).toBeGreaterThan(0);
    expect(seenValues.every((value) => value === undefined)).toBe(true);
    assertValidReport(report, "undefined-result");
    expect(report.cases[0].name).toBe("returns-undefined");
    expect(report.cases[0].params).toEqual({
      boundaries: 1,
      returnsUndefined: true,
    });
  });

  it("skips validation on rejection, preserves original cause, and leaves subsequent runs clean", async () => {
    let checkCalls = 0;
    const sentinel = { kind: "failed" };

    let caught: unknown;
    try {
      await runSuite("reject-test", [
        defineCase({
          name: "rejects-object",
          params: { mode: "reject" },
          async run() {
            await Promise.resolve();
            throw sentinel;
          },
          check() {
            checkCalls += 1;
          },
        }),
      ]);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(SuiteFailureError);
    const failure = caught as SuiteFailureError;
    expect(failure.suite).toBe("reject-test");
    expect(failure.caseName).toBe("rejects-object");
    expect(failure.cause).toBe(sentinel);
    expect(failure.cause).toEqual({ kind: "failed" });
    expect(checkCalls).toBe(0);

    let cleanChecks = 0;
    const report    = await runSuite("clean-after-reject", [
      defineCase<string>({
        name: "succeeds",
        params: { afterFailure: true },
        run() {
          return new Promise((resolve) => {
            setImmediate(() => {
              resolve("ok");
            });
          });
        },
        check(value) {
          cleanChecks += 1;
          expect(value).toBe("ok");
        },
      }),
    ]);

    expect(cleanChecks).toBeGreaterThan(0);
    assertValidReport(report, "clean-after-reject");
  });

  it("preserves undefined rejection cause and skips validation", async () => {
    let checkCalls = 0;

    let caught: unknown;
    try {
      await runSuite("reject-undefined", [
        defineCase({
          name: "rejects-undefined",
          params: { mode: "reject-undefined" },
          async run() {
            await Promise.resolve();
            throw undefined;
          },
          check() {
            checkCalls += 1;
          },
        }),
      ]);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(SuiteFailureError);
    const failure = caught as SuiteFailureError;
    expect(failure.suite).toBe("reject-undefined");
    expect(failure.caseName).toBe("rejects-undefined");
    expect(failure.cause).toBeUndefined();
    expect(checkCalls).toBe(0);
  });

  it("rejects empty suites, blank case names, and duplicate case names", async () => {
    await expect(runSuite("empty", [])).rejects.toMatchObject({
      suite: "empty",
    });

    await expect(
      runSuite("blank-name", [
        defineCase({
          name: "   ",
          params: {},
          async run() {
            return 1;
          },
          check() {},
        }),
      ]),
    ).rejects.toMatchObject({
      suite: "blank-name",
    });

    const dup = defineCase({
      name: "dup",
      params: {},
      async run() {
        return 1;
      },
      check() {},
    });

    await expect(runSuite("duplicate-name", [dup, dup])).rejects.toMatchObject({
      suite: "duplicate-name",
      caseName: "dup",
    });
  });

  it("validates CLI suite selection and emits no stdout on error", () => {
    const cases: ReadonlyArray<ReadonlyArray<string>> = [
      [],
      ["smoke", "extra"],
      ["unknown-suite"],
      ["   "],
      ["toString"],
    ];

    for (const args of cases) {
      const result = runCli(...args);
      expect(result.status).not.toBe(0);
      expect(result.stdout).toBe("");
      expect(result.stderr.length).toBeGreaterThan(0);
    }
  });

  it("exits nonzero without a success report on smoke-fail", () => {
    const result = runCli("smoke-fail");
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/smoke-fail/);
    expect(result.stderr).toMatch(/Expected smoke result 43, received 42/);
  });

  it("skips validation and reports the original thrown object on smoke-reject", () => {
    const result = runCli("smoke-reject");
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/smoke-reject/);
    expect(result.stderr).toMatch(/kind/);
    expect(result.stderr).toMatch(/failed/);
    expect(result.stderr).not.toMatch(/Validation hook must not run/);
  });

  it("succeeds on smoke after negative checks and reports required fields", () => {
    const result = runCli("smoke");
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    const report = JSON.parse(result.stdout) as BenchmarkReport;
    assertValidReport(report, "smoke");
    expect(report.cases).toHaveLength(1);
    expect(report.cases[0].name).toBe("async-promise-boundary");
    expect(report.cases[0].params).toEqual({ boundaries: 1, expected: 42 });
  });
});
