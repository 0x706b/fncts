# Design: Native pattern matching

Status: Implemented in `packages/pattern`. This document records the approved design; see [tasks](./tasks.md) for implementation progress.

[Requirements](./requirements.md) · [Tasks](./tasks.md)

## D1. Goal, scope, and decisions

Replace the `ts-pattern` wrapper in `@fncts/pattern` with native data-pattern matching that uses the existing tsplus compiler. Preserve the approved API and exclusions in [requirements](./requirements.md#request-and-approved-decisions). This document, the requirements, and the tasks together are the implementation contract.

The user chose replacement rather than a parallel wrapper, both authored patterns and automatic guard-backed type patterns, core patterns with compositional captures, bounded deep coverage, both builder modes, deferred execution, inherited candidate properties, and unchecked `run`. The user approved eight structural levels and 64 expanded alternatives as internal coverage limits. The user also approved preserving normal `match` member precedence and using `match(value)` when a native, user-defined, or type-specific operation prevents the getter shorthand. The user also approved a plain boolean result for every `isMatching` call, without positive or negative control-flow narrowing. Match handlers and captures remain the narrowing API. Existing guards, compiler code, schema, and codegen matching remain outside scope.

The design separates runtime execution from type-level interpretation. Guard derivation alone cannot implement partial value patterns, extract captures, or prove that every value of a type passes a guard. A runtime AST interpreter alone cannot provide contextual handler types or exhaustiveness. One derived execution protocol and separate static calculations cover those responsibilities without importing a new matching library.

## D2. Existing code and integration evidence

| Existing path and symbol | Relevance |
| --- | --- |
| `packages/pattern/src/index.ts`, `match` | Imports `ts-pattern`, registers a global `match` getter, and re-exports `isMatching`, `P`, and `Pattern`. Replace this implementation, not its unrelated consumers. |
| `packages/pattern/src/global.d.ts` | Registers the package names through `@@ global`. Extend registration to the native surface. |
| `packages/pattern/package.json` | Has wildcard subpath exports, an existing root `index` export, scripts for build and test, and only `ts-pattern` as a runtime dependency. |
| `packages/pattern/tsconfig.build.json`, `tsconfig.test.json` | Already reference base and test builds. Preserve those relationships and add only any direct reference required by actual typelevel imports. |
| `packages/base/src/data/Guard/definition.ts`, `Guard<A>` | Wraps a one-way `Refinement<unknown, A>`. |
| `packages/base/src/data/Guard/api.ts`, primitive implicits, `deriveStruct`, `deriveUnion`, `deriveLazy` | Reusable guard evidence and examples of mapped structural derivation. |
| `packages/base/src/data/Guard/api.ts`, `deriveTuple`, `deriveRecord` | Existing tuple checks do not enforce exact length, and record derivation does not validate keys. Reuse their contract only through trusted `P.type`, not for strict native tuple/object pattern execution. |
| `packages/base/src/data/Either/instances.ts`, `deriveGuard`, `getFilterable` | Examples of nominal derivation and explicit/automatic typeclass parameters. |
| `packages/base/src/typeclass/Functor.ts` | Example of interfaces with companions and standalone operations exposed as fluent syntax. |
| `packages/base/src/data/{Either,Maybe}/destructors.ts` | Existing ADT-specific fluent `match` operations must not be replaced or shadowed. |
| `tsplus/tsc/internal/checker/checker.go`, property lookup near `getTsPlusMemberType`; `checker/tsplus_members.go`, `getTsPlusMemberType`; bundled `lib.es5.d.ts`, `String.match` | Ordinary properties resolve before extensions, and type-specific fluent operations precede global getters. String regex matching and user-defined `match` members cannot become the builder shorthand. |
| `packages/typelevel/src/{Any,Object,Union,List,Check}.ts` | Reuse equality, union, key, tuple, and conditional utilities. No existing deep finite-product subtraction was found. |
| `packages/config/vitest-aliases.js`, `vitest.config.ts` | Pattern aliases already exist. The root discovers per-package `vitest.config.ts` files. Add pattern's project file using the existing base/schema configuration shape. |
| `packages/codegen/src/barrel.ts`, `packages/codegen/package.json` | Separate direct `ts-pattern` dependency and calls remain unchanged. |

The tsplus derivation reference is `.agents/skills/ts-plus/references/derivation.md`. Automatic parameters run after signature selection and type inference. Failed derivation does not retry an overload. Favor one automatic-evidence signature per operation over overloads that depend on failed evidence to select another interpretation. Export all evidence providers and rules, and use the existing import map in `packages/config/tsplus.config.json` for emitted runtime imports.

External API context: [ts-pattern API](https://github.com/gvergnaud/ts-pattern#api-reference). Similarity concerns the selected surface, not blanket compatibility. No implementation is to be copied from that dependency.

## D3. Modules and public surface

Keep the existing `src/index.ts` as the package entry because published exports and compiler paths already name it. Do not introduce any additional `index.ts` files. New directory modules use adjacent generated barrels.

Proposed files under `packages/pattern`:

| Path | Responsibility |
| --- | --- |
| `src/Match.ts`, `src/Match/definition.ts`, `src/Match/api.ts` | Builder records, `match`, `Match.type`, fluent operations, and shared terminal execution. |
| `src/Pattern.ts`, `src/Pattern/definition.ts`, `src/Pattern/api.ts` | Native node types, constructors, primitive constants, `P`/`Pattern` companion exports, and `P.type`. |
| `src/PatternMatcher.ts`, `src/PatternMatcher/definition.ts`, `src/PatternMatcher/derivations.ts` | Nominal execution evidence, preparation contract, implicit leaves, and structural/node derivation rules. |
| `src/internal/{types,captures,coverage,evaluate}.ts` | Internal successful-input types, capture calculation, finite-case analysis, and shared evaluator as needed. Avoid a helper module if its responsibility fits a named module without duplication. |
| `src/errors.ts` | `InvalidPatternError` and `NonExhaustiveMatchError`. |
| `test/{patterns,captures,match,evidence,types}.test.ts` | Runtime and compiler-backed regression cases. Negative type fixtures must not execute failing calls. |
| `vitest.config.ts` | Discover `build/test/**/*.test.js` using the existing workspace aliases. |
| `README.md` | Usage, exclusions, trust boundaries, compatibility changes, and analysis limits. |

Update `src/index.ts` and `src/global.d.ts`. Add `@fncts/pattern/*` source-path mapping beside the existing root mapping in `packages/config/tsconfig.base.json`, because new module and global subpaths must resolve before distribution artifacts exist. Existing Vitest aliases already cover those subpaths, and the shared Rolldown configuration discovers emitted modules automatically. Add direct workspace dependencies on base and, if its utilities are imported, typelevel. Add the existing test workspace dependency where package conventions require it. Remove only pattern's `ts-pattern` dependency and update `pnpm-lock.yaml`. Preserve the existing root export, wildcard subpath layout, build configuration, and unrelated lockfile entries. Add tsconfig references only when direct imports require them.

The public syntax is:

```ts
match(input)
  .with({ kind: "text", value: P.select("value", P.string) }, ({ value }, whole) => value.length)
  .otherwise(rest => 0);

Match.type<Input>()
  .with({ kind: "text" }, value => value.value.length)
  .otherwise(rest => 0); // (input: Input) => number

P.type<User>();           // automatic Guard<User>
P.type<User>(userGuard);  // explicit override
isMatching(pattern, input); // boolean, automatic execution evidence
isMatching(pattern, input, executionEvidence);
```

`Input` and `User` in these examples stand for user-declared types. `P` and `Pattern` are aliases of the same companion surface. Both expose `_`, `string`, `number`, `boolean`, `bigint`, `symbol`, `nullish`, `nonNullable`, `array`, `optional`, `union`, `intersection`, `not`, `when`, `type`, and `select`. No additional wildcard aliases are required.

The native chain syntax needs tsplus rewriting. Runtime objects do not gain methods or prototype patches. Standalone exported functions remain available for explicit calls. A static companion such as `Match.type` follows existing project annotations and rewrites to `matchType<Input>()`. `withPattern` is the standalone name exposed as fluent `with`; the other operations use `when`, `otherwise`, `exhaustive`, and `run`. Register `match` with the existing `@@ getter global match` shape. The shorthand is available only where tsplus resolves property access to that getter. In particular, `"text".match` remains the native regex method, and a user's existing `match` property remains that property. Existing type-specific fluent destructors also take precedence. Use `match(value)` for collision-free construction, including these inputs. Do not change compiler lookup or override members. Register type-specific fluent operations on the native match type, not globally.

Use one pattern per `with` and one boolean predicate per `when`. An explicit execution-evidence argument follows the handler. `isMatching` is data-first only and explicitly returns `boolean`, never a type predicate. Neither conditional branch narrows the supplied value. This prevents a rejecting guard or union-valued literal from incorrectly excluding values in a false branch. Type-predicate overloads for predicate functions are permitted, but must not depend on failed automatic derivation to select a signature.

## D4. Runtime models and derived execution

### D4.1. Native patterns

Literal primitives, plain object patterns, and fixed tuples are data patterns. Constructor nodes use an exported unique-symbol marker and distinct readonly variants so that an ordinary object pattern with a field named `kind` or `_tag` cannot be mistaken for a constructor node. Node variants hold the runtime subpatterns, predicate, guard, or capture name. They do not run matching during construction.

Use distinct named and anonymous selection variants. A named selection requires a single string-literal name, not a widened or union name. `P.select()` selects the whole present candidate. `P.select(subpattern)` filters an anonymous selection. `P.select(name)` uses a wildcard subpattern, and `P.select(name, subpattern)` filters a named selection. String arguments in the one-argument form mean names; select a string literal anonymously by using a literal-containing subpattern such as `P.union("literal")`.

`union` and `intersection` require at least one member. Raw structural pattern types must have finitely known required keys, without call/construct or index signatures. Reject optional raw pattern keys, dynamic structural unions, class-instance pattern objects, variable-length raw array patterns, and cycles. Explicit nodes express optional candidate fields, alternatives, and variable-length arrays. Broad primitive patterns remain supported as exact runtime values with conservative static coverage.

### D4.2. Evidence protocol

`PatternMatcher<P>` is a nominal tsplus evidence interface. Its public responsibility is to prepare a concrete `P` into a `PreparedPattern`. Preparation validates the supported pattern shape and returns a capture-shape description plus an executor. Conceptually:

```ts
interface PreparedPattern {
  readonly captures: CaptureShape;
  readonly test: (value: unknown, present: boolean) => MatchResult;
}

interface PatternMatcher<P> {
  readonly prepare: (pattern: P, active: WeakSet<object>) => PreparedPattern;
}
```

`MatchResult` is a discriminated success/failure result. A success carries internal selections keyed by literal names or a private anonymous key. `CaptureShape` describes the named/anonymous mode, names, and array-collection boundaries needed for empty arrays and skipped optional nodes. These protocol types must be exported where an explicit evidence implementation needs them. Keep them in the evidence module rather than add an unrelated extension framework.

`present` distinguishes a missing object property from a present `undefined` value. Root calls always pass `true`. Preparation tracks active pattern objects with a per-preparation `WeakSet` and rejects a cycle, but allows shared acyclic subpatterns. It does not retain that set between preparations.

The automatic parameter in `withPattern` and `isMatching` requests `PatternMatcher<P>` after concrete literal-preserving inference. Export implicit leaf evidence where the pattern type is fixed. Export ordered, conditional derivation rules for literal values, native node variants, tuples, and object fields. Leaf/node rules take precedence over general object rules. Derive subpattern evidence through mapped object and tuple parameters using existing compiler mechanisms. Do not register a universal catch-all implicit that masks unsupported patterns. No lazy authored-pattern derivation is required because cyclic patterns are unsupported.

Object evidence includes an exact static field-evidence map. Preparation compares its keys with the actual pattern's own enumerable keys. A hidden extra field, missing declared field, inherited-only pattern field, or unsupported symbol key must not be silently dropped. Reject an unsupported runtime shape with `InvalidPatternError`. Tuple preparation similarly checks length and rejects unsupported enumerable non-index fields. Unique-symbol keys need usable runtime symbols under existing tsplus derivation rules.

Preparation can inspect patterns and allocate closures during chain construction. It must not inspect candidate inputs or call predicates, guards, or handlers. Patterns are stable data for the life of their users. This design does not promise behavior after mutation. For a generic wrapper, receive and forward the required evidence and handler types explicitly rather than assume derivation can inspect an unconstrained future `P`.

Explicit or implicit overrides must implement the same acceptance and capture contract as native evidence. They are a trusted boundary like a user-written type guard. An override is not permission to attach arbitrary coverage semantics to a pattern. Arbitrary custom node protocols are outside scope.

### D4.3. Matching rules

Primitive values use SameValueZero. Built-in primitive nodes use `typeof`. Object matching accepts non-null JavaScript objects, including arrays and callable objects, so a function with the required structural fields can match too. For each prepared field, use `key in candidate` for presence, then read its value once for that node visit. Follow the pattern's own enumerable key order, including symbols. Allow extra candidate fields.

Tuple matching first checks `Array.isArray` and exact length. Array and tuple matching assume dense candidates and visit every numeric index in order, not `every` or an iterator that skips holes. If any index from `0` to `length - 1` is not an own property of the candidate (`!Object.prototype.hasOwnProperty.call(value, i)`), the tuple or `P.array` pattern returns no match immediately. Inherited numeric properties do not fill an array hole. Read each present own index once per node visit. Different branches or logical alternatives may revisit a property. No cross-branch getter memoization is promised.

Every non-optional leaf, including wildcard, literal `undefined`, type guard, and predicate, rejects `present = false`. `optional` accepts it. Selection delegates presence to its subpattern. Union accepts absence if one member does. Intersection accepts absence only if all members do. `not` always rejects absence. At a present `undefined`, optional succeeds without calling its inner matcher.

`union` short-circuits at the first success. `intersection` requires all members. `not` negates a present-value match and carries no captures. Predicate nodes call their predicate once per visit and require a boolean return. Type nodes call their stored guard once per visit. Errors propagate without conversion or retries.

### D4.4. Capture evaluation

Build capture shape during preparation, so it exists even when an array has no elements or optional skips its inner matcher. Reject invalid capture composition before accepting a prepared pattern. The compiler must reject statically evident invalid compositions too.

Each attempt owns its selections. Merge object, tuple, and intersection results only after successful children. Discard failed alternatives and branches. For arrays, aggregate each declared capture into an ordered array, and preserve nested array boundaries. For skipped optional nodes, set every capture under that node to `undefined`, including a whole nested collection value.

Reject duplicate names within one accepted path, multiple independent anonymous sites, mixed modes, and captures anywhere under `not`. Repetition of a capture site by array iteration is not duplication. The same name can occur in separate union alternatives if their complete capture shapes agree. Union alternatives can select different value types. Their capture types are unions, preserving correlations where a handler can observe them.

Named capture records have a null prototype and data properties. Do not merge them through prototype-sensitive assignment. Names such as `__proto__`, `constructor`, and `toString` are ordinary keys. Expose a fresh record to each handler. With captures, call `handler(selected, whole)`. Without captures, call `handler(whole)`. `isMatching` evaluates the pattern but discards selection values.

## D5. Builders and terminal execution

A readonly `Match<Input, Remaining, Output, Mode>` record carries the original input type, an internal remaining-case state, accumulated result union, and either value or function mode. `Remaining` retains the source types and internal observations (such as optional-field absence) described in D6.2; public handler/fallback types use a sound projection back to original input types. At runtime it contains a mode discriminator, a bound value only in value mode, and ordered prepared branches. Type-only fields can carry the type parameters without affecting input data.

`match(value)` creates a value record. `matchType<Input>()` creates a function-mode record. `withPattern` prepares its pattern and appends a branch in a new record. `when` appends a predicate branch without executing it. For this version an immutable copied branch array is sufficient. Do not add a compilation cache, global registry, or public configuration system.

A branch handler is contextually typed from the projected remaining original input and pattern. No-capture branches use `Possible<Project<Remaining>, P>`. Capture branches use `Selections<Project<Remaining>, P>` and the same possible whole input. A plain predicate branch receives the projected remaining input. A type predicate narrows its successful handler but does not shrink coverage.

All terminals use the same ordered evaluator. `otherwise` adds its fallback behavior at execution without mutating the builder. `run` throws on no match. `exhaustive` has the same runtime defense as `run`, but its signature requires the remaining type to be provably `never`. A function-mode terminal closes over immutable branches and returns a function with fresh per-call state. A value-mode terminal executes immediately. Repeated terminal calls execute again. No success flag or selection map lives in a shared builder or closure across invocations.

Handler outputs form a union, including `otherwise`'s result. Do not implicitly await promises. Neither an exception nor a rejected promise triggers another branch. The fallback input type is the remaining type computed from proved coverage, not the complement of all possible successful predicate types.

## D6. Static interpretation and bounded coverage

### D6.1. Three separate calculations

`Possible<I, P>` is a sound over-approximation of the original whole values that can succeed. It narrows discriminants, nested fields, and tuple positions while preserving the input's outer union branches and readonly structure.

For arrays and tuples, candidate inputs are assumed dense and sparse inputs are rejected at runtime. Narrow tuple positions and array elements directly with `Possible`, including when a subpattern accepts `undefined`. For a type guard it intersects with the asserted type. For a plain predicate it retains the possible input. For `not`, only exclude cases that the inner pattern is certified to accept, not cases a partial guard merely describes.

`Selections<I, P>` traverses the capture structure using the declared element types of dense arrays and tuples. No captures means the whole input. Named captures form a readonly record; anonymous capture produces one value. Array boundaries introduce arrays, and optional skips introduce `undefined`. Preserve outer-union correlations rather than independently unioning unrelated captured fields.

`Remaining<I, P>` maintains internal residual cases and subtracts only guaranteed acceptance. Preserve the difference between an original whole-input type and internal observation cells (for optional-field absence) throughout sequential subtraction. Project surviving cases to original input types for public handlers/fallbacks. Neither successful-input narrowing nor the existence of execution evidence proves acceptance of every value in a type. Keep generic, recursive, `unknown`, and `any` cases conservative. A whole-value wildcard can still discharge such input.

Use const type parameters or the compiler-supported equivalent for inline literal preservation. A runtime value with static type `"a" | "b"` represents one of those literals, not an OR pattern. Even if its successful-input approximation is that union, it contributes no literal coverage. The same rule applies to broad `boolean`, numeric values such as `NaN`, and widened primitive values. A single literal type, `null`, `undefined`, or a stable unique-symbol type can certify equality coverage. Explicit built-in nodes such as `P.boolean` certify their whole category.

### D6.2. Finite cases and classification

Operate on each original union member separately. Expand finite choices only along paths mentioned by the current pattern. This preserves correlations such as a message type whose tag determines its payload. Required nested fields and fixed required tuple positions can produce finite products. Model an optional field with an internal absence state plus present values, including `undefined` when its declared type permits it under the compiler configuration.

Each finite case retains its original source type and a separate observation shape. Fixed tuple positions expand only their declared element types (sparse candidates are excluded and rejected at runtime). Classify matching against the observations. Retain the source of any unhandled observation in the public remaining-input projection. Never reconstruct sequential analysis solely from that public projection, because doing so loses which observations earlier branches handled. Optional-presence metadata remains internal and counts toward the expansion budget.

Classify each resulting case as `Always`, `Never`, or `Maybe` for the prepared pattern's static form. Remove only `Always` cases. Keep `Maybe` cases unchanged, or as safely refined residual cells. A partial object pattern requires every mentioned field constraint to be `Always` before its case can be removed. Tuple classification requires exact length and all positions. Captures are transparent to acceptance.

For union nodes, any `Always` alternative makes the case `Always`, and all `Never` makes it `Never`. For intersection, all members must be `Always`, and one `Never` makes it `Never`. For negation, classify an absent field as `Never` before considering the inner pattern. Only on present-value cells, invert `Always` and `Never` for certified inner patterns and keep `Maybe`. Opaque predicate/type checks cannot certify total acceptance, including through `not`. A certified independent union alternative can still cover its own cases.

Do not distribute arbitrary array lengths or element combinations. Variable-length array patterns and optional/rest tuple shapes can narrow successful input but do not provide finite-product coverage in this version. An entire primitive or object union member can still be removed by a known total built-in check or a provably total supported structural pattern. A whole wildcard is always the escape from unresolved analysis.

For example, four patterns matching the four combinations of `{ x: "a" | "b"; y: 0 | 1 }` prove coverage. Three combinations do not. For `["a" | "b", 0 | 1]`, branches `["a", 0]`, `["a", 1]`, and `["b", P.number]` cover all dense observations and prove exhaustion; a sparse array passed at runtime misses all three dense branches and triggers `NonExhaustiveMatchError` (or `otherwise`). Matching each possible field value somewhere is not enough if one combination remains absent. For `{ x?: "a" | "b" }`, the branches `{ x: P.not("a") }` and `{ x: "a" }` do not cover `{}`. Their `exhaustive()` call must fail to compile, their unchecked `run()` must throw for `{}`, and an `otherwise` branch must receive that input.

### D6.3. Limits and safe fallback

Count the root object or tuple as structural level one. A nested object or tuple adds one level. Constructor wrappers and scalar union alternatives do not add structural depth. Process levels one through eight. When traversal would inspect level nine, retain that unresolved case. A root scalar has depth zero.

At each branch subtraction, allow at most 64 expanded residual alternatives in total, across outer union members and products. Count distinct generated cases before subtraction, including optional-presence states, with duplicate elimination where available. A product operation must stop before materializing a 65th alternative. An original input union already larger than 64 remains unexpanded for deep subtraction. The check must bound the expansion itself, not calculate an oversized product and then count it.

If a branch reaches either limit, keep its unproved remainder. Do not encode a cutoff as `never`, do not reset the remaining type to an already handled subset, and do not make it impossible for a later wildcard to finish coverage. Reset per-branch analysis counters, not the semantic remainder or the association between source types and surviving observations. These are internal constants, not public options. Boundary fixtures must demonstrate successful supported analysis at eight levels and 64 cases, safe fallback at nine and 65, and successful fallback/wildcard handling afterward.

Reuse small existing typelevel utilities, but do not assume `Union.ListOf` alone bounds recursion or yields a stable public order. Keep new analysis specific to pattern matching. Before expanding the API implementation, prove the chosen signatures and guarded expansion strategy through compiler fixtures in tasks 1.3 and 1.4. The early bounded-analysis fixture must exercise depth 7/8/9, case counts 63/64/65, and a wildcard after cutoff. It must use the initial production analysis helpers, not a second disposable coverage algorithm. If the existing compiler cannot support the approved design, stop and ask the user. Compiler changes or weaker acceptance criteria need separate approval.

## D7. Errors, compatibility, and trust

`InvalidPatternError` reports unsupported runtime shape or capture composition with a fixed diagnostic category. It must not serialize candidates or enumerate them to compose an error. `NonExhaustiveMatchError` reports that no case matched. Do not embed a dump of the unexpected input in its message. A statically exhaustive match still has this runtime defense because JavaScript callers, assertions, or trusted evidence can violate declared types.

Propagate original thrown values from all user code and property access. Do not wrap them, catch them as ordinary non-matches, or log them automatically. Preparation errors can occur when a branch is added or `isMatching` prepares its pattern. Invalid patterns do not become a silent false result. A fallback handles an ordinary non-match, not an invalid pattern or exception.

This package targets tsplus fluent syntax and is not a drop-in replacement for every ts-pattern feature or plain TypeScript method chain. Document all removed features and the new deferred execution behavior. Preserve root/subpath exports for the new modules, and verify the global getter beside native string matching, user-defined members, and existing ADT fluent methods. State the shorthand's member-precedence restriction in the README and show `match(value)` as the collision-free entry point. Do not patch prototypes or migrate unrelated callers. Leave the independent codegen dependency intact.

`P.type` uses existing `Guard<A>` exactly. Guards can reject members of `A`, and existing derived guards have documented limits in D2. They narrow on success under their trusted contract and never prove coverage. Custom execution evidence must honor its native pattern semantics. This is not a security boundary for hostile JavaScript objects or executable callbacks.

## D8. Test strategy and requirement traceability

Use the repository's custom test layer: `suite`, `test`, and `.assert(...)`, with existing assertion helpers, rather than introducing another assertion framework. Compile tests through the package's existing tsplus test project before Vitest executes emitted files. Place type-only fixtures and negative calls inside never-invoked functions or type contexts so expected compile errors cannot execute at runtime. Reuse the small `Assert`/`Equal` style from `packages/typelevel/test/check.test.ts` for exact inference assertions.

| Test file | Required cases | Requirements |
| --- | --- | --- |
| `patterns.test.ts` | Literal categories, `NaN`, signed zero, unknown inputs, empty/nonempty objects and arrays, exact tuple lengths, rejection of sparse arrays and tuples (with and without inherited numeric properties), inherited fields, symbols, absent versus undefined, optional logical composition, unsupported fields and cycles, short-circuit order and propagated access/predicate failures. | R3–R5 |
| `captures.test.ts` | Named/anonymous whole and filtered selections, object/tuple nesting, empty and nested arrays, skipped optional values, compatible union alternatives, failed-union/intersection/branch rollback, forbidden compositions, safe special names, dense element/whole-container capture types, sparse tuple miss, and correlations. | R7–R8 |
| `match.test.ts` | Both modes and every terminal, no work during construction, parent immutability, first handler only, fallback, repeated and reentrant calls, exceptions and promise results, fresh capture state, original input identity, dedicated no-match error, global getter beside `Maybe`/`Either` destructors, native `String.match`, and a user-defined `match` member. Prove `match(value)` still constructs a builder for each input; add a negative compiler fixture showing that a native/user member is not a builder getter. | R1–R2, R10 |
| `evidence.test.ts` | Auto derivation of literals, nodes, objects, tuples and symbols; local implicit evidence; explicit override; generic forwarding; automatic and explicit/local `Guard`; rejecting guards with no coverage; plain boolean `isMatching` calls with union-valued literals and rejecting guards, with unchanged types in both conditional branches; missing evidence; cross-module runtime imports from emitted code. Overrides used for observation must preserve semantics. | R6, R10 |
| `types.test.ts` | Exact handler and result types, narrowed captures, dense element and whole-container narrowing, readonly/outer-union correlations, nested object/tuple products including complete and incomplete dense tuple cases, source-preserving fallbacks, optional absence, incomplete combinations, widened and union-valued literals, `any`/`unknown`/generics, recursive/open/array remainders, negated guards, the absent-field negation example from D6.2 with matching runtime behavior, depth 7/8/9, case counts 63/64/65 (including dense tuples), and fallback after cutoff. | R8–R9, R11 |

Finite-case tests must pair compiler assertions with runtime examples for the same supported cases. Add public-API integration fixtures that import through the package root, its subpaths, and its global declaration. Verify that root type declarations do not refer to `ts-pattern` and emitted JavaScript uses reachable workspace modules.

Run validation in this order after implementation:

```sh
pnpm build
pnpm build-pack && CI=1 pnpm --filter @fncts/pattern test run
```

Add the per-package Vitest project before treating a test command with zero discovered tests as success. If global regression fixtures reveal a separately affected package, run its filtered tests after building. Do not claim performance results from this design. Record compiler limit failures or substantial fixture slowdowns as blockers rather than silently weakening tests.

## D9. Risks and planning status

The highest risks are contextual handler inference with automatic evidence, emitted imports for derived symbol-keyed evidence, sound deep subtraction, and bounded compiler work. The first implementation tasks test those interfaces and type-level limits before the package removes its old wrapper.

The approved scope includes breaking unsupported ts-pattern behavior. It does not include a broad migration, compiler edits, existing Guard repairs, schema changes, a runtime performance project, or unbounded coverage. Pattern mutation and hostile callbacks remain outside the operating contract.

No prototype, application-code edits, dependency changes, or implementation validation occurred during planning. Independent reviews apply to these documents and relevant existing code, not to a future implementation.
