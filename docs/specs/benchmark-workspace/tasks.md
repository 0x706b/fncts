# Implementation plan: Benchmark workspace

Follow the [design](design.md) in order. Each step depends on the preceding step. [Requirements](requirements.md) use the prefix B.

- [x] 1. Create the private workspace and build configuration.
  - Add `packages/benchmarks/package.json`, `tsconfig.json`, `tsconfig.build.json`, and the root project reference. Declare Tinybench and Node types. Update `pnpm-lock.yaml` with pnpm. Use the existing workspace glob.
  - Make sure that pnpm selects `@fncts/benchmarks` and the package has no publish or distribution step.
  - _Requirements: B1_
- [x] 2. Implement the runner and entry point.
  - Add `src/runner.ts` and `src/main.ts` under the workspace. Implement the case contract, fixed suite selection, sequential warmup and measurement, validation hook, and JSON output from the design.
  - Reject invalid selection, failed tasks, incomplete measurements and invalid statistics. Keep diagnostics separate from successful output.
  - _Requirements: B1, B2, B3_
- [x] 3. Add smoke and failure checks.
  - Add `src/smoke.ts`. Exercise async completion, a failed assertion, a rejected operation and invalid selection. Make sure that failures exit nonzero without a success report and a subsequent valid run succeeds.
  - Check that a successful `undefined` result reaches validation and that an operation that rejects with `{ kind: "failed" }` skips validation and reports that object instead of Tinybench's normalized error. Check the report fields, units, sample counts, and settings. Do not assert a speed threshold.
  - _Requirements: B2, B3_
- [x] 4. Document and validate the standalone workspace.
  - Add `packages/benchmarks/README.md` with build, invocation, suite registration, result capture and revision comparison instructions.
  - Run `pnpm build`, then `pnpm build-pack && CI=1 pnpm test run` for the root build integration. Run `pnpm --filter @fncts/benchmarks bench smoke`, the negative checks, and direct Node JSON capture as described in the design. Confirm that these work without a Channel suite.
  - _Requirements: B1, B2, B3_

The [Channel tasks](../channel-performance/tasks.md) depend on this workspace. They do not block its acceptance.
