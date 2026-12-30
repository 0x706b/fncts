# Tasks: Vitest parameterized tests and modifiers

Status: Planned. Do not start until approved. [Requirements](./requirements.md) · [Design](./design.md)

Keep tasks unchecked until their checks pass. Paths below are relative to the repository root.

- [x] 1. Verify the Vitest 5 contract and prepare isolated registration tests
  - Confirm the installed Vitest version and inspect its declarations and chain implementation for table overloads, template substitutions, conditional receivers, bodyless todo, empty tables and scheduling overrides. Check that `packages/test/package.json` keeps `^5.0.5` optional.
  - In `packages/test/test/vitest.test.ts`, isolate the Vitest mock from native suite registration. Record native chain selections and arguments without executing callbacks. Establish passing baseline checks for the three entry points, aliases and property helper bindings.
  - _Requirements: R1.1–4, R2.1–3, R4.1–3, R5.3–4._

- [x] 2. Adapt ordinary registration and migrate options in the same change
  - In `packages/test/src/vitest.ts`, introduce the shared adapter and variant-specific callable types. Preserve lazy arguments and runner completion. Defer scoped construction. Keep existing entry points, helpers and aliases.
  - Move each timeout before its body without changing its value:
    - `packages/base/test/collection/iterable.test.ts` — `concat toArray is concatenation`
    - `packages/base/test/collection/immutable/conc.test.ts` — `buffer used` (leave the suite timeout alone)
    - `packages/base/test/collection/immutable/readonlyArray.test.ts` — `concat length is sum`
    - `packages/io/test/io.test.ts` — `unit.forever is safe`
  - Update the IO example in `.agents/skills/testing-base/SKILL.md`. Check compilation for additional options-last callers.
  - In `packages/test/test/vitest.integration.test.ts`, compile both supported forms and direct lazy expressions. Check deferred construction and promise completion. Use uncalled `@ts-expect-error` examples for options-last, numeric timeouts and unsatisfied service requirements.
  - _Requirements: R3.1–5, R4.1, R5.1–4._

- [x] 3. Add recursive modifier chains
  - Implement all eight selectors from R2 on each variant. Preserve the native receiver and runner. Carry the last explicit scheduling choice per branch and resolve it at registration, not through native `.concurrent` or a nonexistent native `.sequential`. Preserve todo overloads through later modifiers. Distinguish a second-argument function from options without calling it.
  - Compile all four ordinary todo forms from R2.3 on each variant. Assert that `(name)` and `(name, options)` forward no handler, that `meta` survives, and that neither body-bearing form evaluates its body. Reject bodyless calls without `.todo`.
  - Extend isolated tests for both `.skip.concurrent` and `.concurrent.skip`, branch independence, `.only`, default scheduling, explicit overrides and options forwarding. Reject variant changes after modifiers at compile time.
  - Check `it(name, { concurrent: false }, body)` registers sequentially and IO without an override leaves `concurrent` unset. On all variants test `.concurrent.sequential` with `{ concurrent: true }` and `.sequential.concurrent` with `{ concurrent: false }`. Verify the last modifier wins without mutating shared options.
  - Exercise both outcomes of each conditional, skipped and todo body counters, `.fails` with rendered failures and rejected promises, and scheduling with deterministic coordination. Never focus the real suite.
  - _Requirements: R2.1–4, R3.1–4, R4.1–3, R5.1._

- [x] 4. Bind tables and verify case isolation
  - Add `.each` and `.for` to every variant and modifier chain. Forward native tables and templates, adapting only the registered body. Test options-first calls through both methods.
  - Repeat the scheduling precedence checks through `.each` and `.for`. Compare `.each([[1, 2], 3])` against native Vitest: row 0 receives one array argument and row 1 receives one number, regardless of execution order.
  - Compare native titles and arguments for scalar, object, mutable tuple, readonly tuple and tagged-template inputs. Check empty-table behavior without leaving a failing suite. Assert inferred parameter and context types, including the native limits on templates.
  - Carry todo overloads through both table methods. Check all four forms, including `it.todo.each([1, 2])("case %i")` and `it.concurrent.todo.for(rows)(name, options)`. Verify row names and counts, preserved options, no handler for bodyless calls and no execution of supplied bodies.
  - Reject bodyless tables without `.todo`, non-callback table bodies, invalid IO requirements, unsupported argument orders and post-table modifiers in uncalled type tests.
  - Verify fresh environments per IO case, independent scoped acquisition and finalization on success and failure, and no construction for skipped rows. Check rendered messages and user locations, not just whether `.fails` passed.
  - _Requirements: R1.1–4, R2.1–4, R3.1–5, R4.1–3, R5.1–2._

- [x] 5. Verify the published API and downstream suites
  - From the repository root, run in order:
    ```sh
    pnpm build
    pnpm build-pack
    CI=1 pnpm --filter @fncts/test --filter @fncts/base --filter @fncts/io test run
    ```
  - Inspect emitted declarations for variant-specific signatures and absence of options-last overloads. Confirm the compiled wrapper, renderer and migrated downstream tests ran, with no accidental focused cases or unused negative type assertions.
  - _Requirements: R1–R5._
