# Requirements: Benchmark workspace

As a fncts maintainer, I want to run the same benchmark against two builds on Node so that I can distinguish changes in execution time from changes in the test setup.

## B1. Independent workspace

1. When pnpm discovers the workspace, it shall list a private `@fncts/benchmarks` package in `packages/benchmarks` with a direct Tinybench dependency.
2. When the repository builds, TypeScript Plus shall compile the runner and its smoke suite. Node shall run the compiled code without a test runner or a source loader.
3. When a maintainer adds a suite, the runner shall accept it without changes to published packages. The workspace shall work without Channel workloads.

## B2. Execution and correctness

1. When a maintainer selects a registered suite, the runner shall execute its named cases sequentially with warmup and measurement phases. It shall await each invocation, including cleanup.
2. When a case runs, the runner shall allow the suite to validate its result outside the timed operation. It shall not report a successful comparison for invalid work.
3. If selection, setup, execution, validation, or cleanup fails, or a measurement is incomplete, the process shall identify the failure and exit unsuccessfully. If an operation rejects, the runner shall skip result validation and report the original cause. It shall not present a partial run as a successful one.

## B3. Comparable results

1. When a suite succeeds, the runner shall report the suite, case names, workload parameters, runtime, measurement settings, sample count, median latency in milliseconds per invocation, and throughput with units.
2. When maintainers compare revisions, the workspace instructions shall explain how to build each revision, hold the harness and environment constant, and save separate results.
3. When maintainers run the smoke suite, it shall demonstrate async completion, result validation, and usable measurements. A separate negative check shall demonstrate a nonzero exit on failure.

## Boundaries

No publishing, CI performance thresholds, automatic revision switching, or domain-specific acceptance rules. The [Channel specification](../channel-performance/requirements.md) owns its cases and decision rule. See [design](design.md) and [tasks](tasks.md).
