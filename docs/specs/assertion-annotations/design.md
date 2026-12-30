# Design: Assertion annotations

[Requirements](./requirements.md) · [Tasks](./tasks.md)

The [source design](../../designs/27-12-2026.assertion-annotations.md) defines the interfaces, algorithms, and file changes for this spec. The sections below map those decisions to requirements without duplicating the implementation examples. All paths are relative to `packages/test/src`.

## Typed keys and ordered storage (R1, R2)

Follow the schema key pattern without importing schema. `data/AssertionAnnotation.ts` defines a typed key with an identifier, `Tag<V>`, `combine`, and optional `format(value, av, ctx): Maybe<ShowComputation>`. Implement `Hashable`, `Equatable`, the type guard, and tsplus type, companion, and static declarations. Use the [five key payloads and formatting rules](../../designs/27-12-2026.assertion-annotations.md#4-selected-approach-key-decisions-and-reasons) from the source design. `Format` stores a callback; the other four keys carry the data previously held by `AssertionMeta`.

`data/AssertionAnnotationMap.ts` imports the key as a type only. A `HashMap` stores values; a `ReadonlyArray` stores each key once in order of last annotation. Hash bucket order cannot represent precedence. On replacement, merge the previous and incoming values, remove the equivalent key from the order, and append the incoming key. Fold `that.order` through `annotate` for map combination. Associative combination requires an associative user merge function.

For equality, compare map sizes, then use `Iterable.corresponds` over both orders. Use `context.comparator` for each key pair and for `this.get(left)` versus `that.get(right)`. Do not compare arrays by reference or zip hash map iterators.

## Assertion construction and execution (R1, R3)

`AssertionIO` owns the empty default. `Assertion` forwards the optional map to `super`. Construction APIs forward maps; equality, negation, labels, and binary combinators attach the corresponding built-in key to the assertion they create.

A wrapper alone cannot change the assertion captured by `Assertion.make`. Both pipeable operations therefore use the [shared rewrite algorithm](../../designs/27-12-2026.assertion-annotations.md#4-selected-approach-key-decisions-and-reasons) in `control/AssertionIO/internal.ts`. Map synchronous results directly and effectful results through `IO.map`. Compare `av.assertion.value` to the original assertion by identity, not by render text or result identity. Return unrelated values unchanged. For a match, rebuild the value with a lazy reference to the wrapper and defer the recursive rewrite of `av.result.value` inside `LazyValue`. This handles fresh `asSuccess` and `asFailure` results without forcing them or adding frames.

Each annotation adds a mapping pass. Defer optimization until measurements justify it. Check both receiver types because `Assertion` inherits the `AssertionIO` tsplus tag.

## Renderer and import boundaries (R4, R5)

Move shared input, comparison, chain, and header helpers into `control/TestRenderer/internal.ts`. Import assertion values from `data/AssertionValue/definition.js` rather than the barrel. Built-in keys import those helpers, not `formatters.ts`. The renderer reads the map from the assertion, so it needs no runtime key import. Exclude both internal files from their barrels. Preserve existing public input and context exports via `formatters.ts`.

Pass `diffOptions?: EqualityDiffOptions` from `createTestFormatters` into the failure context and the standalone default context. Preserve an existing wrapped context. Replace metadata dispatch in place with `annotations.order.findLastMap`, looking up each value and invoking its optional formatter. Missing formatters and `Nothing()` decline; if every key declines, leave the next renderer in control. Do not change formatter registration.

Use `data.ts` for type discovery only. Consumers import runtime values from `@fncts/test/data/AssertionAnnotation` and `@fncts/test/data/AssertionAnnotationMap`. Direct `AssertionMeta` consumers must migrate to keys and `.annotations`.

## Verification (R1–R5)

Use `test/renderer.test.ts` for public API type checks, map semantics, execution counters, lazy results, failure chains, and formatter output. Keep existing renderer expectations intact. The [task list](./tasks.md) specifies fixtures and validation commands in execution order.
