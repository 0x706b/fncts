# Design: Vitest parameterized tests and modifiers

Status: Proposed, not approved for implementation. [Requirements](./requirements.md) · [Tasks](./tasks.md) · [Source note](../../designs/29-12-2026.vitest-test-api.md)

## Registration boundary (R1, R2, R4, R5)

Keep the adapter in `packages/test/src/vitest.ts`. Replace the separate registrations for plain, IO and scoped IO tests with a small factory. Each wrapper holds a native Vitest chain and a fixed fncts runner. No shared mutable modifier state or separate row model is needed.

| Entry point | Default `concurrent` option | Body result before adaptation |
| --- | --- | --- |
| `it` | `true` | `TestResult`, `Promise<void>` or `void` |
| `it.io` | omitted | `IO<TestEnvironment, E, TestResult>` |
| `it.io.scoped` | omitted | `IO<TestEnvironment \| Scope, E, TestResult>` |

Expose only the agreed methods. A proxy over all of Vitest would advertise unsupported operations such as fixture extension. Resolve modifier properties lazily so constructing a chain does not recursively build every possible successor. Start all variants from `V.it`. Each non-scheduling modifier wraps the corresponding native chain with the same runner and scheduling choice. Call `skipIf`, `runIf`, `each` and `for` on their native receiver, not as detached functions.

Attach `io` only to the root and `scoped` only to the original IO entry point. Keep the four existing property helper bindings on the root, including the concurrent implementations of `checkAll` and `checkAllIO`. Export the same object as `test`. Leave `describe` and `suite` alone.

### Registration flow

1. Keep the last explicit scheduling choice on each wrapper branch: `.concurrent` sets `true`, `.sequential` sets `false`. Vitest 5.0.5 has no `.sequential`, and native `.concurrent` takes precedence over `options.concurrent`, so do not put either on the native chain. At registration, resolve `explicitChoice ?? options?.concurrent ?? variantDefault`. Pass a fresh options object with that value when defined; otherwise omit `concurrent` so IO inherits Vitest's settings. Preserve other options and never mutate the caller's object.
2. For a table, forward the array or template strings and substitutions to the native method. Return a registration function, not another chain. Vitest owns parsing, case names, row expansion and empty-table diagnostics.
3. Parse ordinary and bound table calls the same way. If `typeof secondArg === "function"`, it is the body. Otherwise the second argument holds options and the third holds the body, if present. TypeScript Plus wraps ordinary lazy expressions in functions, so this check never evaluates them. Forward resolved options before the adapted callback. For a bodyless todo, forward only the name and any resolved options. Do not create a handler.
4. At execution, pass the native `.each` arguments through unchanged. Vitest spreads rows only if every row is an array; do not spread individual arrays in a mixed table. For `.for`, pass the intact row and context. Ordinary lazy bodies receive no new arguments.

For example, `it.io.scoped.concurrent.for(rows)(name, options, body)` selects scoped execution, records `concurrent: true` on the wrapper and binds the table. At registration the wrapper passes `concurrent: true` in the options before the adapted body. Only the last callback, invoked by Vitest for a case, may construct the effect.

## Execution and failures (R3)

Keep `runTest` and `runTestIO` as the execution boundaries. Give each a thunk that invokes the original body with its case arguments. For scoped IO, construct the effect and apply `.scoped` **inside** the thunk passed to `runTestIO`. This keeps acquisition and cleanup local to one case. Do not cache a provided environment or scoped effect across rows.

Return the runner's completion to Vitest. Do not catch and reformat exceptions, rejected promises, or failed effects in the adapter. The existing runners render failed `TestResult`s; Vitest must observe the resulting failure for `.fails` to work. Check stack locations through the new callback frames before considering any change to stack filtering.

## Public types and migration (R1–R5)

Use recursive callable types with separate entry-point members. Keep both body-bearing overloads on every chain. Once `.todo` appears, retain the additional `(name)` and `(name, options)` overloads through later modifiers and table binding. Vitest 5.0.5 accepts bodyless table calls at runtime but its table declarations require a handler. Keep any type adjustment for that mismatch local to native registration. Retain ordinary `Lazy` parameters and generic IO error types. Table callbacks use explicit parameters and the selected variant's result constraint. Model `.each` tuple positions separately from `.for` whole rows. Check the emitted declarations as well as source calls so a broad implementation signature cannot leak unsupported overloads.

The installed Vitest 5.0.5 declarations (`ChainableTestContextMap`) and runner (`createTaskCollector` and `createSuiteCollector`) establish the native modifier set, row handling and scheduling precedence. The wrapper's last-modifier rule extends native precedence to `.sequential`. Verify the adapter against the installed version during implementation.

Move options ahead of the body at the sites listed in [task 2](./tasks.md), preserving timeout values. The optional peer update is already present in the working tree. Do not change global imports, the export map or the lockfile for this migration.

## Verification

- **Isolated registration tests** (`packages/test/test/vitest.test.ts`): record the native receiver, chain, registration arguments and callback presence. Cover focus without registering a real `.only`. Check independent chains do not affect one another.
- **Real execution and type tests** (`packages/test/test/vitest.integration.test.ts`): compare row arguments and names with Vitest, exercise each runner and check lifecycle counters after execution. Use deterministic coordination for overlap and cleanup. Keep negative type examples in uncalled code. Use isolated collection for native diagnostics that would otherwise fail the suite.
- **Regression tests:** run `renderer.test.ts` and the affected package suites using the build order in [task 5](./tasks.md). Vitest discovers compiled `build/test/**/*.test.js`; direct source transpilation would miss TypeScript Plus rewrites.
