# Design: Benchmark workspace

[Requirements](requirements.md) · [Tasks](tasks.md)

## Package and build (B1)

Create `packages/benchmarks` as a private ESM package named `@fncts/benchmarks`. Both `pnpm-workspace.yaml` and the root package already include `packages/*`. Add a root `tsconfig.json` project reference. Follow `packages/scripts/tsconfig.json` and `tsconfig.build.json` for the solution and TypeScript Plus build. Emit `src` to `build/esm` and use Node-compatible `.js` relative imports. Declare Node types and `tinybench` directly as development dependencies and update `pnpm-lock.yaml` with pnpm. Match the root versions, including Tinybench `^6.2.2`. Do not remove existing dependencies or add distribution or publication steps.

Use [Tinybench](https://github.com/tinylibs/tinybench) because the repository already resolves it and it measures async tasks with separate warmup and measurement phases. The `bench` script runs `node ./build/esm/main.js`. Build before measurement. The runner never builds or checks out code.

## Runner contract (B1, B2)

From the root, run `pnpm --filter @fncts/benchmarks bench smoke`. Require one suite name. In `src/main.ts`, select a known suite by name from a fixed list. Reject unknown names and extra arguments. Never import a path supplied by the caller. Load only the selected suite so the smoke check stays independent of future packages.

In `src/runner.ts`, expose a package-local case helper with these inputs:

- `name`: a unique, nonempty case name within the suite.
- `params`: a record of string, number, or boolean workload settings.
- `run(): Promise<T>`: one complete operation, including resource release on all exits.
- `check(result: T): void`: a synchronous assertion that throws on incorrect work.

The helper registers a task on the suite's `Bench`. Keep the result in a case-local slot. Set `async: true` explicitly. The timed callback awaits `run`, stores its result, sets a separate result-ready flag and returns no measurement overrides. Tinybench calls `afterEach` even when `run` rejects. In both phases, validate outside the timer only if the flag is set. This distinguishes a successful `undefined` result from a rejection and preserves the original execution or cleanup error. Clear the slot and flag in `finally` even if validation throws. Do not share mutable case state across invocations. The suite must await cleanup inside `run`, not in the assertion hook.

Use sequential execution, `throws: true`, warmup enabled, `warmupTime: 250`, `warmupIterations: 3`, `time: 1000`, and `iterations: 10`. Times are in milliseconds. Tinybench can exceed the time budget to meet the iteration minimum. Run tasks with `await bench.run()`. Reject empty suites, duplicate names, incomplete results, zero samples, and nonpositive or nonfinite reported times or rates. Tinybench can replace a thrown object with an empty `Error`. Before rethrowing from the timed callback or assertion hook, save the first failure as `{ caseName, cause }` in a run-local slot. This also preserves a rejection with `undefined`. At the entry point, report the saved failure if present, otherwise report the caught failure. Include the suite and case when known. Pass the original value to Node's stderr diagnostic formatter instead of assuming a `message` property. Set a nonzero exit status. Never emit a success report before every task passes.

## Output and repeatability (B3)

Emit one JSON object on stdout from Node. Include `suite`, Node version, platform, architecture, the settings above, and `cases`. Each case contains `name`, `params`, `samples` (measurement count), `medianMs` (`result.latency.p50`), and `opsPerSecond` (`result.throughput.mean`, complete invocations per second). Read the completed result's latency sample count, not a warmup count. Do not compare throughput as if it were elements per second.

In `packages/benchmarks/README.md`, document the script and direct invocation `node packages/benchmarks/build/esm/main.js smoke > smoke.json` from the root to avoid package-manager output. Explain how to use identical harness sources, dependencies, Node version and flags, hardware, power settings, and inputs. Build each revision separately with `pnpm build` then `pnpm build-pack` so package exports resolve to that revision's distribution. Save each fresh process's report separately with the revision and environment. Never time builds. Do not treat smoke timings as performance targets.

## Checks (B1–B3)

Add `src/smoke.ts` with one async case that crosses a promise boundary and returns a known value. Assert that value in `check`. Exercise the same runner with a deliberately wrong expected value in a separate `smoke-fail` invocation. This is a failure fixture, not a measured workload. Check that it exits nonzero without a successful report. Also exercise an unknown suite and a rejected task through the failure fixture or a focused runner test. Reject with `{ kind: "failed" }` and make sure that stderr includes the original `kind` and value, the runner skips `check`, and no result remains. Make sure that a following successful run starts clean. Verify the JSON fields and positive measurements after the project build. No CI timing gate or general benchmark framework is needed.

The [Channel plan](../channel-performance/design.md) adds the `channel` suite later. It owns its dependencies, cases, and comparison rule.
