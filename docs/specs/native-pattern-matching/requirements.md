# Requirements: Native pattern matching

Status: Approved requirements for the native implementation in `packages/pattern`.

[Design](./design.md) · [Tasks](./tasks.md)

## Request and approved decisions

Original request: “Functional data-driven pattern matching implementation with an API similar to ts-pattern using the tsplus derivations/implicits/auto features.”

The user explicitly approved replacing the existing `@fncts/pattern` wrapper with native matching. The approved scope includes authored data patterns with derived execution evidence, type patterns backed by automatic or explicit `Guard<A>`, compositional captures, bounded deep structural coverage, value-bound matching, and reusable matching functions. Builders defer matching until execution and use the first matching branch. Candidate properties can be inherited. Coverage limits are eight structural levels and 64 expanded alternatives. Include unchecked `run` as well as `otherwise` and checked `exhaustive`.

The user also approved making `isMatching` return a plain boolean for every pattern, without TypeScript control-flow narrowing. Narrowing stays inside match handlers and captures because partial checks cannot safely exclude the successful-input type in a false branch.

The user also approved preserving normal member precedence for the shorthand: `value.match` is available only where tsplus resolves it to the global getter. Native, user-defined, and type-specific `match` operations retain precedence. `match(value)` is the collision-free entry point.

The approved approach uses immutable records, standalone functions, and tsplus fluent annotations. Execution evidence, successful-input types, capture types, and guaranteed coverage are separate. Existing guards remain unchanged and do not supply coverage proofs. This approval authorizes planning documents, not implementation.

## R1. Public matching API

As a library user, I want value matching and reusable matching functions with the same branch behavior.

1. WHEN a caller uses `match(value)` THEN the library SHALL create a value-bound builder. WHEN tsplus resolves `value.match` to the global getter rather than an existing member or higher-precedence extension THEN that getter SHALL create the same kind of builder. Existing members SHALL retain their precedence.
2. WHEN a caller uses `Match.type<Input>()` THEN the library SHALL create an input-independent builder whose terminal operation returns an `(input: Input) => Result` function.
3. WHEN a caller chains `with(pattern, handler)` or `when(predicate, handler)` THEN the builder SHALL preserve branch order and infer the union of handler result types.
4. WHEN a caller uses `otherwise(handler)` THEN execution SHALL use that handler only if every preceding branch fails and SHALL include its result type in the output union.
5. WHEN a caller uses `exhaustive()` THEN the compiler SHALL permit the call only if the remaining input is provably empty.
6. WHEN a caller uses `run()` THEN execution SHALL NOT require a compile-time coverage proof.
7. WHEN a caller uses `isMatching(pattern, value)` THEN the library SHALL use the same pattern semantics and return a plain `boolean` without exposing captures or narrowing either control-flow branch.
8. WHEN a caller imports `P` or `Pattern` THEN both names SHALL expose the same native pattern constructors.

## R2. Deferred, immutable evaluation

As a caller, I want predictable execution without shared matching state.

1. WHEN a caller constructs or extends a chain THEN the library SHALL NOT execute matching predicates, guards, or handlers and SHALL NOT mutate its parent builder.
2. WHEN a value terminal runs or a reusable function receives an input THEN the evaluator SHALL visit branches in order, stop after the first successful branch, and call only its handler.
3. WHEN a reusable function runs more than once or reentrantly THEN each invocation SHALL use separate matching and capture state.
4. WHEN a predicate, guard, property access, or handler throws THEN the evaluator SHALL propagate the original thrown value without trying another branch or fallback.
5. WHEN an unmatched `run` or `exhaustive` executes THEN it SHALL throw `NonExhaustiveMatchError` without serializing the input into the error message.
6. WHEN a terminal runs repeatedly THEN it SHALL evaluate again rather than cache a previous handler result.

Patterns and their contents must remain unchanged while builders or reusable functions use them. No snapshotting or mutation support is promised.

## R3. Literals and built-in primitive checks

As a caller, I want exact values and broad primitive checks to have distinct meanings.

1. WHEN a primitive literal pattern executes THEN it SHALL compare the runtime pattern value with the candidate using SameValueZero equality: `NaN` matches `NaN`, and `0` matches `-0`.
2. WHEN `P._` executes on a present value THEN it SHALL match that value, including `null` and `undefined`.
3. WHEN `P.string`, `P.number`, `P.boolean`, `P.bigint`, or `P.symbol` executes THEN it SHALL use the corresponding JavaScript `typeof` category. `P.number` includes `NaN` and infinities.
4. WHEN `P.nullish` or `P.nonNullable` executes THEN it SHALL respectively accept only `null | undefined` or every present value other than those two values.
5. WHEN a literal pattern has a widened or union static type THEN it SHALL still compare with one runtime value and SHALL NOT claim coverage of its entire static type.

Supported literal values are strings, numbers, booleans, bigints, symbols, `null`, and `undefined`.

## R4. Structural patterns

As a caller, I want nested patterns that match data without requiring exact object shapes.

1. WHEN an object pattern executes THEN it SHALL test the pattern's own enumerable string and symbol keys, allow extra candidate keys, and accept a candidate property found through the prototype chain.
2. WHEN a required candidate property is absent THEN the object pattern SHALL fail, even if its subpattern matches an explicit `undefined` value.
3. WHEN `P.optional(pattern)` executes THEN it SHALL accept `undefined` or a successful subpattern. In an object field it SHALL also permit absence, including through supported capture and logical composition.
4. WHEN a tuple pattern executes THEN it SHALL require an array of exactly the same length and test every position in order.
5. WHEN `P.array(pattern)` executes THEN it SHALL require a dense array and test every index in order. An empty array SHALL match. If any numeric index from `0` to `length - 1` is not an own property (a hole), `P.array(pattern)` SHALL NOT match.
6. WHEN a structural pattern executes THEN it SHALL NOT mutate the pattern or candidate. Each visited property or index SHALL be read at most once per node visit.
7. IF a pattern has unsupported structural shape or runtime fields that its derived evidence cannot interpret THEN the library SHALL reject it through a compiler diagnostic or `InvalidPatternError`, rather than ignore fields.

## R5. Logical and predicate patterns

As a caller, I want to combine patterns without writing a new matcher.

1. WHEN `P.union(...)` executes THEN it SHALL try alternatives in argument order and stop at the first success.
2. WHEN `P.intersection(...)` executes THEN it SHALL test members in argument order and require all to succeed.
3. WHEN `P.not(pattern)` executes THEN it SHALL negate a present-value match and SHALL NOT itself permit a missing object field.
4. WHEN `P.when(predicate)` or a builder's `when` branch executes THEN it SHALL use a boolean predicate, preserve type-predicate narrowing where supplied, and SHALL NOT assume the predicate accepts every value of its narrowed type.
5. WHEN predicates or type guards occur in a pattern THEN those checks SHALL NOT provide guaranteed coverage, including through negation.

## R6. Type patterns and tsplus evidence

As a tsplus user, I want derived execution with explicit control where derivation is not suitable.

1. WHEN `with` or `isMatching` omits its execution evidence THEN tsplus SHALL supply `PatternMatcher<P>` for the inferred concrete pattern type through derivation or implicit evidence.
2. WHEN a caller supplies execution evidence explicitly THEN that argument SHALL take precedence over automatic derivation.
3. WHEN matching occurs inside a generic function THEN the caller SHALL be able to accept and forward execution evidence rather than depend on deriving an unknown future type in the generic body.
4. WHEN `P.type<A>()` omits its guard THEN tsplus SHALL supply `Guard<A>`. An explicit guard SHALL override it.
5. WHEN a type pattern succeeds THEN the handler SHALL narrow according to `A`, but that pattern SHALL contribute no total-coverage proof.
6. WHEN a local implicit supplies execution evidence or a guard THEN the matching API SHALL support the compiler's normal implicit selection rules.
7. IF evidence cannot be derived THEN the compiler SHALL report the missing evidence without silently falling back to an unrelated interpretation.

Execution evidence overrides are trusted. They must preserve the native pattern's acceptance, missing-field, and capture contract. Guards and user refinements are also trusted one-way checks. The feature does not prove that custom evidence or existing guards are correct.

## R7. Compositional captures

As a caller, I want typed values selected from a successful pattern.

1. WHEN a pattern has no captures THEN its handler SHALL receive the narrowed whole input.
2. WHEN a pattern has named captures THEN its handler SHALL receive a record of selected values as its first argument and the narrowed whole input as its second argument.
3. WHEN a pattern has one anonymous capture THEN its handler SHALL receive that selected value as its first argument and the narrowed whole input as its second argument.
4. WHEN a capture has a subpattern THEN it SHALL succeed only if that subpattern succeeds, and its value type SHALL reflect the actual selected value. Element captures SHALL use the declared element type of dense arrays and tuples without adding a synthetic `undefined`.
5. WHEN captures occur inside arrays THEN they SHALL collect into arrays in input order, including empty arrays. Nested collection boundaries SHALL remain nested.
6. WHEN an optional pattern skips an absent or undefined value THEN every capture declared beneath that skipped pattern SHALL produce `undefined`.
7. WHEN a subpattern, alternative, intersection, or branch fails THEN its captures SHALL NOT leak into another attempt.
8. IF a pattern mixes named and anonymous captures, repeats a capture name on one successful path, contains multiple anonymous sites on one successful path, or puts captures beneath `not` THEN the library SHALL reject that pattern.
9. IF union alternatives expose different capture names, anonymous modes, or collection structures THEN the library SHALL reject the union. Alternatives with the same shape SHALL permit different selected value types.
10. WHEN a capture name is `__proto__`, `constructor`, or another inherited object key THEN it SHALL behave as data without modifying an object's prototype.

## R8. Successful-input and result types

As a TypeScript user, I want handlers and results to reflect the patterns I write.

1. WHEN a branch matches part of an input union THEN its handler SHALL receive a sound approximation of possible successful values that preserves outer-union correlations and readonly structure.
2. WHEN nested finite fields or tuple positions narrow THEN their handler and capture types SHALL reflect that narrowing where ordinary access to the original dense container supports it.
3. WHEN earlier branches have proved coverage THEN later handlers and the fallback SHALL use a sound projection of the remaining original inputs, without removing cases covered only by predicates or guards.
4. WHEN patterns use inline literals THEN inference SHALL preserve those literal types without requiring routine `as const` annotations. Separately declared widened patterns SHALL remain conservative.
5. WHEN input is `unknown`, `any`, generic, or too complex for precise analysis THEN the library SHALL NOT turn uncertainty into a false exhaustiveness proof.

## R9. Bounded deep coverage

As a caller, I want compile-time detection of missing finite structural combinations.

1. WHEN required nested object fields or fixed tuple positions contain finite alternatives THEN coverage analysis SHALL distinguish their combinations and preserve correlations between outer union members. Fixed tuple positions assume dense tuples and SHALL expand only their declared element types.
2. WHEN object fields are optional THEN analysis SHALL distinguish absence, present `undefined`, and present defined values before removing a case. A negated field pattern SHALL classify absence as not accepted, regardless of its inner pattern.
3. WHEN a literal, built-in check, structural pattern, capture, or logical combination provably accepts every value in a remaining finite case THEN analysis SHALL remove that case.
4. WHEN one combination remains unmatched THEN `exhaustive()` SHALL remain unavailable, even if each field value appears somewhere in the preceding branches.
5. WHEN analysis would inspect a ninth structural level or expand beyond 64 alternatives THEN it SHALL retain unresolved input instead of treating it as empty. A terminal requiring coverage SHALL remain rejected unless another branch proves the remainder covered.
6. WHEN recursive types, open shapes, variable-length collection contents, unresolved generics, dynamic literal patterns, or other unsupported cases prevent proof THEN analysis SHALL retain the unproved remainder.
7. WHEN an explicit whole-value wildcard covers retained input THEN the builder SHALL allow `exhaustive()` even after an earlier analysis cutoff.

## R10. Package integration and compatibility

As a maintainer, I want a native package without unrelated migrations.

1. WHEN implementation completes THEN `@fncts/pattern` SHALL stop importing or depending on `ts-pattern`, while the independent use in `@fncts/codegen` SHALL remain unchanged.
2. WHEN package exports and global declarations load THEN the native API SHALL work through the existing package entry and supported subpaths without prototype patching.
3. WHEN the global `value.match` getter is registered THEN existing native members, user-defined members, and ADT-specific fluent `match(...)` operations SHALL retain their behavior. Documentation SHALL direct callers to `match(value)` when a member collision prevents the shorthand.
4. WHEN implementation adds dependencies THEN it SHALL reuse workspace packages and existing tooling without introducing a new external matching dependency.
5. WHEN users read the package documentation THEN it SHALL list the native surface, exclusions, breaking changes, deferred execution, capture restrictions, evidence trust boundary, guard limitations, and coverage limits.
6. WHEN implementation changes package dependencies THEN it SHALL update the workspace lockfile without removing `ts-pattern` entries still needed by other packages.

## R11. Validation

As a maintainer, I want regressions visible at both compile time and runtime.

1. WHEN the implementation is validated THEN tests SHALL cover R1–R10 through public APIs, including both builder modes and automatic, implicit, and explicit evidence.
2. WHEN compiler tests run THEN they SHALL include positive type assertions and negative `@ts-expect-error` cases for incomplete coverage, unsupported patterns, invalid captures, and missing evidence.
3. WHEN coverage tests run THEN they SHALL include nested cross-products, outer-union correlations, optional fields, negation of an absent optional field, dense tuple coverage (complete and incomplete), dynamic patterns, rejecting guards, and cases immediately below, at, and above both limits.
4. WHEN runtime tests run THEN they SHALL include deferred execution, first-match order, repeated/reentrant calls, propagated failures, capture rollback, inherited and symbol properties, rejection of sparse arrays and tuples (including inherited numeric properties), invalid patterns, and unmatched terminals. Paired compiler fixtures SHALL prove dense element/whole-container narrowing, dense element captures, and no `isMatching` narrowing for dynamic literals or rejecting guards.
5. WHEN repository validation runs THEN it SHALL run `pnpm build` before `pnpm build-pack && CI=1 pnpm --filter @fncts/pattern test run`.

## Exclusions and operating contract

This is not full ts-pattern compatibility. Exclude Map/Set/record patterns, variadic tuple patterns, specialized string/number refinements, schema integration, compiler changes, guard fixes, multiple-pattern `with` overloads, custom exhaustive-error callbacks, curried `isMatching`, and sparse candidate arrays/tuples.

Supported authored patterns have statically known required structural keys and fixed tuple shapes. Use explicit optional nodes for optional candidate fields, `P.array` for variable-length arrays, and `P.union` for alternatives. Dynamic structural pattern unions, raw optional-key pattern types, index-signature pattern objects, class-instance pattern objects, and cyclic authored patterns are unsupported. These restrictions concern patterns, not all possible candidate input types.

The library does not sandbox getters, proxies, predicates, handlers, guards, or evidence factories. Matching is synchronous. An async handler's promise is an ordinary result value, not an instruction to await or try another branch. No runtime performance target or unbounded compiler-analysis guarantee is approved.
