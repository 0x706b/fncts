# Requirements: Assertion annotations

[Design](./design.md) · [Tasks](./tasks.md) · [Source design](../../designs/27-12-2026.assertion-annotations.md)

Replace `AssertionMeta` in `@fncts/test` so users can extend an assertion without editing a closed union or registering a global formatter. Removing `AssertionMeta` and `.meta` breaks callers that use them directly. Implementation changes are limited to `packages/test`. Changes to `TestAnnotation`, `TestAnnotationMap`, and `packages/schema` are out of scope.

## R1. Typed annotations

**User story:** As an assertion author, I want to attach typed data to synchronous and effectful assertions without changing how I run them.

1. WHEN callers construct an `Assertion` or `AssertionIO` THEN the assertion SHALL expose the supplied `annotations` map or `AssertionAnnotationMap.empty` if omitted.
2. WHEN users define an `AssertionAnnotation<V>` THEN the key SHALL support hashing, equality, a merge function, and an optional formatter receiving the typed value, assertion value, and formatter context.
3. WHEN users call `.annotate(key, value)` THEN the result SHALL retain the receiver's `Assertion<A>` or `AssertionIO<A>` type, and the compiler SHALL reject values incompatible with the key.
4. WHEN consumers import the key and map from their `@fncts/test/data/` modules THEN both SHALL be available at runtime and the key SHALL expose `Equality`, `Negation`, `Label`, `Combinator`, and `Format`.

## R2. Ordered, immutable maps

**User story:** As a library author, I want predictable merging and comparison because annotation order affects failure messages.

1. WHEN a caller looks up a key THEN `get` SHALL return `Just(value)` for a present key and `Nothing()` for an absent key.
2. WHEN a caller annotates a map THEN the new map SHALL contain the key once, in last position, without changing the original map.
3. WHEN a key already exists THEN both `annotate` and `combine` SHALL use `key.combine(previous, incoming)`; built-in keys SHALL keep the incoming value.
4. WHEN combining maps THEN the result SHALL match applying the right map's entries to the left map in right-map order.
5. WHEN comparing maps under strict or deep equality THEN maps SHALL compare equal exactly when their ordered keys and corresponding values compare equal under the supplied context, regardless of hash collisions or insertion history.

## R3. Execution and failure details

**User story:** As a test author, I want annotations to change presentation without changing the test result or executing extra effects.

1. WHEN an annotated assertion runs THEN it SHALL preserve the outcome and execute the underlying assertion once per run.
2. WHEN a result refers to the original assertion THEN the corresponding value SHALL refer to the annotated assertion and preserve its tested value, expression, and source location.
3. WHEN nested results are deferred THEN annotation SHALL NOT force them during rewriting, and subsequent evaluation SHALL apply the same identity rule to nested self-references.
4. WHEN results contain genuine child assertions or fresh recursive success or failure results THEN failure details SHALL retain child assertions without duplicating frames.

## R4. Formatting and fallback

**User story:** As a test author, I want to override one assertion's message and fall back to existing rendering when my formatter declines.

1. WHEN formatting an assertion THEN the renderer SHALL try formatting keys from newest to oldest, skip keys without formatters, and stop at the first `Just(ShowComputation)`.
2. WHEN a formatter returns `Nothing()` THEN the renderer SHALL try earlier keys and, if none accept, continue to the existing recursive and generic formatters.
3. WHEN a custom key or `AssertionAnnotation.Format` supplies a message THEN the renderer SHALL use it at the top level and within recursive, negated, or labeled assertions.
4. WHEN formatting `FailureDetails` or a standalone `AssertionValue` THEN the annotation formatter SHALL receive the configured equality diff options.
5. WHEN no custom formatter overrides a built-in assertion THEN equality, diff, negation, label, combinator, and recursive output SHALL remain unchanged.

## R5. Package boundaries and verification

**User story:** As a maintainer, I want the migration to preserve existing formatter integrations and avoid circular imports.

1. WHEN the migration is complete THEN `packages/test` SHALL contain no `AssertionMeta` references or assertion `.meta` access.
2. WHEN public barrels are generated THEN internal helpers SHALL remain private and existing formatter exports, `makeAssertionFormatter`, and `registerAssertionFormatter` SHALL remain available with unchanged calling conventions.
3. WHEN the workspace build, package circular dependency check, and packed `@fncts/test` tests run THEN all SHALL pass, including the new type and runtime checks.
