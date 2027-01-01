import { Bench } from "tinybench";

export type BenchmarkParamValue = string | number | boolean;

export type BenchmarkParams = Readonly<Record<string, BenchmarkParamValue>>;

export interface BenchmarkCase<T = unknown> {
  readonly name: string;
  readonly params: BenchmarkParams;
  readonly run: () => Promise<T>;
  readonly check: (result: T) => void;
}

export interface AnyBenchmarkCase {
  readonly name: string;
  readonly params: BenchmarkParams;
  readonly run: () => Promise<unknown>;
  readonly check: (result: never) => void;
}

export function defineCase<T>(benchmarkCase: BenchmarkCase<T>): BenchmarkCase<T> {
  return benchmarkCase;
}

export interface BenchmarkSettings {
  readonly warmup: boolean;
  readonly warmupTime: number;
  readonly warmupIterations: number;
  readonly time: number;
  readonly iterations: number;
}

export interface BenchmarkRuntime {
  readonly node: string;
  readonly platform: NodeJS.Platform;
  readonly arch: string;
}

export interface BenchmarkCaseReport {
  readonly name: string;
  readonly params: BenchmarkParams;
  readonly samples: number;
  readonly medianMs: number;
  readonly opsPerSecond: number;
}

export interface BenchmarkReport {
  readonly suite: string;
  readonly runtime: BenchmarkRuntime;
  readonly settings: BenchmarkSettings;
  readonly cases: ReadonlyArray<BenchmarkCaseReport>;
}

export const BENCHMARK_SETTINGS: BenchmarkSettings = {
  warmup: true,
  warmupTime: 250,
  warmupIterations: 3,
  time: 1000,
  iterations: 10,
};

export class SuiteFailureError extends Error {
  readonly suite: string;
  readonly caseName: string | undefined;
  readonly cause: unknown;

  constructor(suite: string, caseName: string | undefined, cause: unknown) {
    const target = caseName === undefined ? suite : `${suite} / ${caseName}`;
    super(`Benchmark failure in ${target}`);
    this.name     = "SuiteFailureError";
    this.suite    = suite;
    this.caseName = caseName;
    this.cause    = cause;
  }
}

interface RecordedFailure {
  readonly caseName: string;
  readonly cause: unknown;
}

interface RegisteredCaseMeta {
  readonly name: string;
  readonly params: BenchmarkParams;
}

function isPositiveFiniteNumber(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export async function runSuite(
  suiteName: string,
  suiteCases: ReadonlyArray<AnyBenchmarkCase>,
): Promise<BenchmarkReport> {
  if (suiteName.trim().length === 0) {
    throw new SuiteFailureError(suiteName, undefined, new Error("Suite name must be a nonempty string"));
  }

  if (suiteCases.length === 0) {
    throw new SuiteFailureError(suiteName, undefined, new Error("Suite must contain at least one case"));
  }

  const bench = new Bench({
    name: suiteName,
    concurrency: null,
    throws: true,
    warmup: BENCHMARK_SETTINGS.warmup,
    warmupTime: BENCHMARK_SETTINGS.warmupTime,
    warmupIterations: BENCHMARK_SETTINGS.warmupIterations,
    time: BENCHMARK_SETTINGS.time,
    iterations: BENCHMARK_SETTINGS.iterations,
  });

  let firstFailure: RecordedFailure | undefined = undefined;
  const seenNames = new Set<string>();
  const registeredCases: Array<RegisteredCaseMeta> = [];

  const recordFailure = (caseName: string, cause: unknown): void => {
    if (firstFailure === undefined) {
      firstFailure = { caseName, cause };
    }
  };

  for (const benchmarkCase of suiteCases) {
    const name = benchmarkCase.name;
    if (typeof name !== "string" || name.trim().length === 0) {
      throw new SuiteFailureError(suiteName, undefined, new Error("Case name must be a nonempty string"));
    }
    if (seenNames.has(name)) {
      throw new SuiteFailureError(suiteName, name, new Error(`Duplicate case name: ${name}`));
    }

    seenNames.add(name);
    registeredCases.push({ name, params: { ...benchmarkCase.params } });

    let lastResult: unknown = undefined;
    let hasResult           = false;

    bench.add(
      name,
      async () => {
        hasResult  = false;
        lastResult = undefined;
        try {
          lastResult = await benchmarkCase.run();
          hasResult  = true;
        } catch (cause) {
          recordFailure(name, cause);
          throw cause;
        }
        return undefined;
      },
      {
        async: true,
        afterEach() {
          if (!hasResult) {
            lastResult = undefined;
            return;
          }
          const result = lastResult;
          try {
            (benchmarkCase.check as (result: unknown) => void)(result);
          } catch (cause) {
            recordFailure(name, cause);
            throw cause;
          } finally {
            lastResult = undefined;
            hasResult  = false;
          }
        },
      },
    );
  }

  try {
    await bench.run();
  } catch (caught) {
    if (firstFailure !== undefined) {
      const failure: RecordedFailure = firstFailure;
      throw new SuiteFailureError(suiteName, failure.caseName, failure.cause);
    }
    throw new SuiteFailureError(suiteName, undefined, caught);
  }

  if (firstFailure !== undefined) {
    const failure: RecordedFailure = firstFailure;
    throw new SuiteFailureError(suiteName, failure.caseName, failure.cause);
  }

  const cases: Array<BenchmarkCaseReport> = [];

  for (const caseMeta of registeredCases) {
    const task = bench.getTask(caseMeta.name);
    if (task === undefined) {
      throw new SuiteFailureError(suiteName, caseMeta.name, new Error("Missing task result after run"));
    }

    const result = task.result;
    if (result.state !== "completed") {
      const cause =
        result.state === "errored" ? result.error : new Error(`Incomplete task result state: ${result.state}`);
      throw new SuiteFailureError(suiteName, caseMeta.name, cause);
    }

    const samples      = result.latency.samplesCount;
    const medianMs     = result.latency.p50;
    const opsPerSecond = result.throughput.mean;

    if (!Number.isInteger(samples) || samples <= 0) {
      throw new SuiteFailureError(
        suiteName,
        caseMeta.name,
        new Error(`Invalid measurement sample count: ${String(samples)}`),
      );
    }
    if (!isPositiveFiniteNumber(medianMs)) {
      throw new SuiteFailureError(
        suiteName,
        caseMeta.name,
        new Error(`Invalid median latency (ms): ${String(medianMs)}`),
      );
    }
    if (!isPositiveFiniteNumber(opsPerSecond)) {
      throw new SuiteFailureError(
        suiteName,
        caseMeta.name,
        new Error(`Invalid throughput (ops/s): ${String(opsPerSecond)}`),
      );
    }

    cases.push({
      name: caseMeta.name,
      params: caseMeta.params,
      samples,
      medianMs,
      opsPerSecond,
    });
  }

  return {
    suite: suiteName,
    runtime: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
    },
    settings: { ...BENCHMARK_SETTINGS },
    cases,
  };
}
