import { runSuite, SuiteFailureError } from "./runner.js";
import { SUITES } from "./suites.js";

function formatAvailableSuites(): string {
  const names = Object.keys(SUITES).sort();
  return names.length === 0 ? "(none)" : names.join(", ");
}

function reportFailure(suiteName: string | undefined, error: unknown): void {
  if (error instanceof SuiteFailureError) {
    const label =
      error.caseName === undefined ? `suite "${error.suite}"` : `suite "${error.suite}", case "${error.caseName}"`;
    console.error(`Benchmark failed in ${label}:`, error.cause);
  } else if (suiteName !== undefined) {
    console.error(`Benchmark failed in suite "${suiteName}":`, error);
  } else {
    console.error("Benchmark failed:", error);
  }
  process.exitCode = 1;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0].trim().length === 0) {
    console.error(`Expected exactly one suite name. Available suites: ${formatAvailableSuites()}`);
    process.exitCode = 1;
    return;
  }

  const suiteName = args[0];
  if (!Object.hasOwn(SUITES, suiteName)) {
    console.error(`Unknown benchmark suite "${suiteName}". Available suites: ${formatAvailableSuites()}`);
    process.exitCode = 1;
    return;
  }

  try {
    const cases  = await SUITES[suiteName]();
    const report = await runSuite(suiteName, cases);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    reportFailure(suiteName, error);
  }
}

await main();
