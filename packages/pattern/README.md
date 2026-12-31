# @fncts/pattern

Native data-driven pattern matching for TypeScript Plus (`tsplus`). This package replaces the previous `ts-pattern` wrapper with immutable builders, derived `PatternMatcher<P>` execution evidence, guard-backed `P.type<A>()` patterns, compositional captures, and bounded deep structural coverage analysis.

## Entry Points and Fluent Syntax

This package relies on `tsplus` fluent rewriting for chained calls (`.with(...)`, `.when(...)`, `.otherwise(...)`, `.run()`, `.exhaustive()`). Runtime objects do not gain prototype methods. Standalone functions (`match`, `matchType`, `withPattern`, `when`, `otherwise`, `run`, `exhaustive`, `isMatching`) are exported from `@fncts/pattern` and `@fncts/pattern/Match` for explicit calls.

```ts
import type {} from "@fncts/pattern/global";

// Value-bound matching (collision-free entry point)
const length = match(input)
  .with({ kind: "text", value: P.select("value", P.string) }, ({ value }, whole) => value.length)
  .otherwise(() => 0);

// Reusable matcher function
const evaluate = Match.type<Input>()
  .with({ kind: "a" }, (a) => a.value)
  .with({ kind: "b" }, (b) => b.label.length)
  .exhaustive();

// Global shorthand getter (only where no higher-precedence member wins)
const result = input.match
  .with({ kind: "a" }, (a) => a.value)
  .otherwise(() => -1);

// Plain boolean check (never narrows either control-flow branch)
if (isMatching({ kind: "a" }, input)) {
  // `input` keeps its original type here and in `else`.
}
```

### Member Precedence for `value.match`

When `@fncts/pattern/global` is loaded, `value.match` resolves to the global getter only when no ordinary property or higher-precedence type-specific extension matches. Existing native members (such as `String.prototype.match`), user-defined `match` properties, and ADT destructors (such as `Maybe.match` and `Either.match`) keep precedence. Use `match(value)` as the collision-free entry point for those values.

## Terminals

- `otherwise(handler)`: runs `handler` with the projected remaining input when every preceding branch fails, and includes its return type in the output union.
- `run()`: executes without a compile-time exhaustiveness proof and throws `NonExhaustiveMatchError` if no branch matches.
- `exhaustive()`: compiles only when the remaining input is provably empty (`never`). It retains the same runtime `NonExhaustiveMatchError` defense.

In `Match.type<Input>()` mode, each terminal returns `(input: Input) => Result`.

## Patterns (`P` and `Pattern`)

`P` and `Pattern` are aliases of the same companion object:

- **Literals**: strings, numbers, booleans, bigints, symbols, `null`, and `undefined` compared with SameValueZero (`NaN` matches `NaN`, `0` matches `-0`).
- **Wildcard and primitive checks**: `P._` (matches any present value including `null` and `undefined`), `P.string`, `P.number` (includes `NaN` and infinities), `P.boolean`, `P.bigint`, `P.symbol`, `P.nullish`, and `P.nonNullable`.
- **Structural patterns**: plain objects with statically known required keys, fixed-length tuples, and `P.array(pattern)`.
- **Presence and logical nodes**: `P.optional(pattern)`, `P.union(...)`, `P.intersection(...)`, `P.not(pattern)`, and `P.when(predicate)`.
- **Type patterns**: `P.type<A>()` with an automatic or explicit `Guard<A>`.
- **Captures**: `P.select()`, `P.select(subpattern)`, `P.select(name)`, and `P.select(name, subpattern)`.

### Property, Presence, and Array Semantics

- Object patterns validate their own enumerable string and symbol keys, allow extra candidate keys, and accept inherited candidate properties. Each visited property or index is read at most once per node visit.
- Required candidate properties must be present (`key in candidate`); an absent property does not match `undefined` or `P._`.
- `P.optional(pattern)` accepts an absent property, an explicit `undefined`, or a matching subpattern. It skips calling the inner matcher when absent or `undefined`.
- `P.not(pattern)` negates present values and always rejects absent object fields.
- Fixed tuples enforce exact length. Both tuples and `P.array` assume dense candidate arrays and tuples: every numeric index from `0` to `length - 1` must be an own property of the candidate. If any index is a hole (even with an inherited numeric property), the tuple or `P.array` pattern does not match. Empty arrays still match `[]` and `P.array(pattern)`, and a top-level `P._` still matches any value including a sparse array.

## Evidence and Guard Trust Boundary

- `with` / `withPattern` and `isMatching` accept a trailing `/** @@ auto */` `PatternMatcher<P>` parameter. Local `@@ implicit local` evidence and explicit arguments override derivation.
- Generic wrappers should accept and forward `PatternMatcher<P>` (and `Guard<A>` for `P.type<A>()`) explicitly rather than expect derivation on unconstrained type parameters.
- Explicit or implicit `PatternMatcher<P>` overrides are trusted to preserve native acceptance, presence, and capture semantics.
- `P.type<A>()` uses the existing `@fncts/base` `Guard<A>` contract as a one-way check. Existing guards can reject members of `A` and have documented limits (for example, `deriveTuple` does not enforce exact length and `deriveRecord` does not validate keys). Type patterns and predicates (`P.when`, `when`) never supply exhaustiveness coverage, including under `P.not`.

## Compositional Captures

- No captures: `handler(whole)`.
- Named captures: `handler(selections, whole)`, where `selections` is a fresh null-prototype data record (safe for `__proto__`, `constructor`, and `toString`).
- One anonymous capture: `handler(selection, whole)`.
- `P.array` collects captures into arrays in element order (including empty arrays) and preserves nested collection boundaries.
- Skipped `P.optional` nodes produce `undefined` for every capture declared beneath them.
- Failed subpatterns, alternatives, intersections, and branches never leak captures.
- Mixing named and anonymous modes, repeating a capture name on one successful path, declaring multiple anonymous sites on one successful path, placing captures under `P.not`, using widened or union capture names, or combining union alternatives with different capture names/modes/collection depths are rejected at compile time and runtime (`InvalidPatternError`).

## Deferred, Immutable Execution and Errors

- Constructing or extending a builder does not mutate its parent builder and does not execute predicates, guards, property accesses, or handlers.
- Branches execute synchronously in order; only the first matching branch's handler runs.
- Repeated or reentrant calls re-evaluate with isolated per-call state. Promises returned by handlers are ordinary result values.
- Thrown errors from getters, predicates, guards, or handlers propagate unchanged without trying later branches or `otherwise`.
- `InvalidPatternError` and `NonExhaustiveMatchError` use fixed diagnostic messages and never serialize candidate inputs.
- Authored patterns must remain unchanged while builders or reusable functions use them.

## Coverage Limits

Bounded deep structural coverage uses two internal limits:

- **Maximum structural depth**: 8 levels (root object/tuple is level 1; scalar unions and constructor wrappers do not add depth).
- **Maximum expanded alternatives**: 64 residual cases per branch subtraction, counting optional-presence states.

When either limit would be exceeded (or on recursive types, open index signatures, variable-length arrays, `any`, `unknown`, unresolved generics, widened/union literals, predicates, or guards), coverage analysis retains the unresolved remainder instead of treating it as empty. An explicit whole-value wildcard (`P._`) can still complete coverage after a cutoff.

## Explicit Exclusions and Breaking Changes

This package is not full `ts-pattern` compatibility. It excludes:

- `Map`, `Set`, and record patterns; variadic tuple patterns; specialized string/number refinements; schema integration; compiler changes; existing `Guard` fixes; multiple-pattern `with` overloads; custom exhaustive-error callbacks; and curried `isMatching`.
- Dynamic structural pattern unions, raw optional-key pattern types, index-signature pattern objects, class-instance pattern objects, and cyclic authored patterns.
- Sparse candidate arrays and sparse candidate tuples (holes are rejected at runtime by tuple and `P.array` patterns; they do not match `[undefined]`, `[P._]`, or `P.array(P._)`).
- `isMatching` never returns a type predicate and does not narrow either conditional branch.
- Execution is strictly deferred until a terminal runs; there is no eager matching mode.
