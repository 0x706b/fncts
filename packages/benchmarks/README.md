# @fncts/benchmarks

Private standalone workspace for running repeatable Node benchmarks against built fncts packages using [Tinybench](https://github.com/tinylibs/tinybench).

This package is never published and has no distribution build step. The `smoke` suite validates async execution, result checking, and report output; do not treat smoke timings as performance targets.

## Build before running

The runner executes compiled ESM output in `build/esm/` directly under Node without a loader or test runner. Always build before measuring, and never time builds.

From the repository root:

```sh
pnpm build
```

When benchmarking published workspace packages, also build their distribution artifacts so package exports resolve to the revision under test:

```sh
pnpm build-pack
```

## Run suites

From the repository root, use the workspace script:

```sh
pnpm --filter @fncts/benchmarks bench smoke
```

To capture clean JSON without package-manager output, invoke Node directly from the repository root:

```sh
node packages/benchmarks/build/esm/main.js smoke > smoke.json
```

The CLI accepts exactly one registered suite name. Missing arguments, extra arguments, unknown names, setup/execution/validation failures, and incomplete measurements exit with a nonzero status, write diagnostics to stderr, and emit no success report on stdout.

## Smoke and negative checks

- `smoke`: runs an async case across a promise boundary and verifies its result.
- `smoke-fail`: deliberately fails validation to verify nonzero exit and no JSON report.
- `smoke-reject`: rejects with `{ kind: "failed" }` to verify validation is skipped and the original thrown value is reported to stderr.

Run the Vitest checks, lint, and format checks with:

```sh
pnpm --filter @fncts/benchmarks test
pnpm --filter @fncts/benchmarks lint
pnpm --filter @fncts/benchmarks format
```

## Output format and units

On success, the runner prints one JSON object to stdout containing:

- `suite`: selected suite name.
- `runtime`: `node` version, `platform`, and `arch`.
- `settings`: measurement settings (`warmup`, `warmupTime` ms, `warmupIterations`, `time` ms, `iterations`). Tinybench may exceed time budgets to satisfy minimum iteration counts.
- `cases`: array of completed case measurements:
  - `name`: case name.
  - `params`: workload parameters (`string | number | boolean` values).
  - `samples`: completed measurement latency sample count (`latency.samplesCount`, excluding warmup).
  - `medianMs`: median latency (`latency.p50`) in **milliseconds per complete invocation**.
  - `opsPerSecond`: mean throughput (`throughput.mean`) in **complete invocations per second**. Do not treat this as elements per second unless the case explicitly processes one element per invocation.

## Register a new suite

1. Add a suite module under `packages/benchmarks/src/` (use `.js` extensions on relative imports).
2. Export each benchmark case using `defineCase`:
   - `name`: unique nonempty name within the suite.
   - `params`: record of `string | number | boolean` settings.
   - `run()`: returns a `Promise<T>` performing one complete operation, including resource cleanup on all exits.
   - `check(result)`: synchronous assertion run outside the timer; skipped if `run()` rejects.
3. Register the suite centrally in the fixed `SUITES` map in `src/suites.ts` using a dynamic import that returns the suite's array of exported cases.
4. Do not modify published packages just to register a suite. Do not import caller-supplied paths.

## Comparing revisions

To isolate changes in execution time from setup differences:

1. Hold identical benchmark harness sources, dependencies, Node version and flags, hardware, power settings, and workload inputs across both runs.
2. Build each revision separately with `pnpm build` then `pnpm build-pack`.
3. Run each revision in a fresh Node process using direct invocation and save each JSON report to a separate file labeled with the revision and environment (for example, `results/<suite>-<rev>.json`).
4. Never mix timings across different builds in one process, and never compare runs collected under different settings or hardware states.
