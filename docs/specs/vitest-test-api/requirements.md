# Requirements: Vitest parameterized tests and modifiers

Status: Draft for review. This spec does not authorize implementation.

[Source decisions](../../designs/29-12-2026.vitest-test-api.md) · [Design](./design.md) · [Tasks](./tasks.md)

## R1. Register cases from a table

As a test author, I want to run the same assertion or effect against several inputs and identify each case by name.

1. WHEN an author uses `.each` or `.for` on `it`, `it.io`, or `it.io.scoped` with an array or tagged template THEN the wrapper SHALL match Vitest 5's row expansion and title formatting, including its behavior for empty tables.
2. WHEN every row is an array THEN `.each` SHALL spread each row into positional arguments. OTHERWISE it SHALL pass each row as one argument, including the intact `[1, 2]` in `[[1, 2], 3]`.
3. WHEN a case executes THEN `.for` SHALL pass the whole row followed by the native Vitest test context.
4. WHEN TypeScript Plus checks a table callback THEN the wrapper SHALL preserve scalar, object, mutable tuple and readonly tuple inference, type the `.for` context, and match Vitest 5's tagged-template typing without promising inferred column names.

## R2. Select cases and expected outcomes

As a test author, I want to control which cases run without changing how fncts executes them.

1. WHEN an author selects any of the three variants THEN the wrapper SHALL support `.skip`, `.only`, `.concurrent`, `.sequential`, `.fails`, `.todo`, `.skipIf(condition)` and `.runIf(condition)` in either order with other modifiers before ordinary registration or `.each`/`.for`.
2. WHEN a chain selects, skips, or marks a test as an expected failure THEN Vitest SHALL apply its normal selection and outcome rules to the chosen variant, including failures reported by fncts.
3. WHEN a chain includes `.todo` THEN ordinary and bound `.each`/`.for` registrations SHALL accept `(name)` and `(name, options)` in addition to `(name, body)` and `(name, options, body)`. IF the body is omitted THEN the wrapper SHALL preserve options and register each todo without a callback.
4. WHEN an author tries to change variant after a modifier or add a modifier after binding a table THEN the public types SHALL reject the chain.

## R3. Preserve execution and resource lifetimes

As a test author, I want each executed case to report its own failure and clean up its resources.

1. WHEN tests are registered THEN the wrapper SHALL defer all bodies, including scoped effect construction, until execution. IF a case is skipped or todo THEN its body SHALL never run.
2. WHEN a plain body returns `void`, a `TestResult`, or a `Promise<void>` THEN the wrapper SHALL preserve synchronous results, await completion, and propagate failures and rejections to Vitest.
3. WHEN an IO or scoped IO case executes THEN the wrapper SHALL supply a fresh `TestEnvironment` and propagate effect failures. WHEN a scoped case executes THEN it SHALL have its own scope and release acquired resources on success and failure.
4. WHEN a body returns a failed fncts assertion directly or through IO THEN the wrapper SHALL preserve the rendered message and user source location.
5. WHEN a body requires services THEN the public types SHALL accept only requirements satisfied by `TestEnvironment` for IO or `TestEnvironment | Scope` for scoped IO, for ordinary and table registrations alike.

## R4. Preserve scheduling

As a test author, I want adding a modifier or table to leave scheduling unchanged unless I request a change.

1. WHEN no scheduling override applies THEN plain tests SHALL retain concurrent registration through chains and tables, including `.only` and `.skip` metadata. IO and scoped IO SHALL retain Vitest's configured default.
2. WHEN no scheduling modifier is present THEN an explicit `options.concurrent` SHALL override the default. In particular, `it(name, { concurrent: false }, body)` SHALL run sequentially.
3. WHEN scheduling modifiers are present THEN the last one SHALL override both the defaults and `options.concurrent`. `.concurrent.sequential` SHALL run sequentially and `.sequential.concurrent` SHALL run concurrently. The wrapper supplies `.sequential` because Vitest 5.0.5 has no such modifier.

## R5. Migrate registration syntax and preserve existing helpers

As a package consumer, I want one options position and continued support for existing two-argument tests.

1. WHEN registering a body on any variant, chain or bound table THEN the wrapper SHALL accept `(name, body)` and `(name, options, body)` and reject options-last and numeric timeout overloads.
2. WHEN registering ordinary tests THEN TypeScript Plus SHALL continue to accept direct lazy assertion and IO expressions. WHEN a table body is supplied THEN it SHALL be a callback. Only chains containing `.todo` SHALL allow registration without a body.
3. WHEN consumers import the wrapper THEN `test === it` SHALL hold, `describe` and `suite` SHALL remain native aliases, and `check`, `checkIO`, `checkAll` and `checkAllIO` SHALL retain their existing root-only behavior.
4. WHEN the new signatures ship THEN repository callers and the testing example SHALL use options-first syntax, and the optional Vitest peer SHALL target `^5.0.5`.

## Exclusions

No fixture extension, new hooks, benchmarks, ordinary test-context API, modifier chains on property helpers, export-map changes, unrelated renderer work, or dependency changes beyond the optional peer update. Options-last callers outside this repository must migrate. Vitest 4 is no longer a declared target.
