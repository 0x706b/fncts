# Requirements: Guard correctness

Status: The user approved the plan, not implementation. See [Design](./design.md) and [Tasks](./tasks.md).

The review of `packages/base/src/data/Guard/` identified 12 issues. As a library caller, I want explicit guards and guards that TypeScript Plus selects with `Derive<Guard<T>>()` to agree on the cases below. I need to use a value after `.is` succeeds without a second test for missing fields or positions.

## R1. Built-in selection and compatibility (findings 1, 2, 6)

1. When a caller derives a guard with built-in rules, the guard shall accept each supported member of `string | number`, `string | null`, `number | undefined`, and `string | null | undefined` and reject unrelated values. Plain primitive and literal guards shall retain their own domains.
2. When a caller supplies a base guard to `Guard.nullable`, the result shall accept `null`, `undefined`, and exactly the other values the base accepts.
3. When callers use existing guard names or assign `Guard.string` to `Guard<string | number>`, these uses shall still compile. The assignment does not expand the runtime predicate. User-supplied implicit guards are outside the built-in selection guarantee.

## R2. Structs and partials (findings 6, 7)

1. When a caller uses `Guard.struct`, `Guard.partial`, or a derived field map, the guard shall reject arrays, functions, null, and primitives. It shall allow extra properties on other objects.
2. When a declared field has a string or symbol key, only an own input property shall count. A missing required field or a present value that fails its guard shall fail the test. An inherited optional field shall count as absent.
3. When a field is optional, absence and explicit `undefined` shall pass. A present `null` shall pass only if its field guard accepts `null`. All fields in a partial are optional.

## R3. Records and dictionaries (findings 1, 7)

1. When the input is not a non-null, non-array object, both guards shall reject it. An empty object shall pass.
2. When a caller tests a string dictionary, the guard shall test every enumerable own string property and ignore all other keys. When a caller tests a `PropertyKey` record, including `Guard.record`, the guard shall also test every own symbol property, even non-enumerable ones. One failing value shall reject the input.

## R4. Arrays and tuples (findings 3–5, 8)

1. When the input is not an array, array and tuple guards shall reject it. For each position within the accepted length, the guard shall test the indexed value. A hole that reads as `undefined` shall pass only where `undefined` is valid.
2. When an array is empty, ordinary mutable and readonly array guards shall accept it and non-empty guards shall reject it. For non-empty arrays every element must satisfy its guard.
3. When a caller supplies explicit tuple components or derives a fixed tuple, the guard shall require exactly the declared length and the correct guard at each position. Short, long, and reversed incompatible tuples shall fail without an exception.
4. When a derived tuple has a trailing optional part, the guard shall accept lengths from the required count through the total count. Optional positions shall accept `undefined` or their declared values. A required position that permits `undefined` must still exist within the length.

## R5. Validation types (finding 9)

As a caller, I want the result type to retain every brand that the runtime validations establish.

1. When the base guard fails, no validation shall run. Otherwise the result shall pass only if every validation succeeds.
2. When callers supply one or more validations, the result type shall include the base and all corresponding brands together. With no validations it shall retain the base type and behavior.

## R6. Regression coverage and scope (findings 10–12)

1. When a normal input fails the rules above, `.is` shall return `false`. This does not require catching errors from user predicates, proxies, or getters.
2. When maintainers run the base tests and build, dedicated runtime and type tests shall cover R1–R5. Equivalent explicit and derived entry points shall use the same cases where both exist.
3. When maintainers inspect Guard, they shall find shared runtime logic for related constructors, one ordinary readonly array rule and one static `record` annotation.

Only Guard behavior, its primitive registrations in `@fncts/base`, and tests are in scope. Do not change Schema, TypeScript Plus, other primitive behavior, dependencies, or stored data. Do not add variadic tuple support or redesign user-provided implicit resolution.
