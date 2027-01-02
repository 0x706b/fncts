# Requirements: Schema parser fixes

Status: Approved scope. Planning only. [Design](./design.md) · [Tasks](./tasks.md)

## Scope

Address all seven findings from the review of `packages/schema/src/Parser/interpreter.ts`. The requirements use the original finding numbers. A parser decodes or encodes a value and returns a success or failure. A guard tests whether a value matches a schema and returns a boolean.

Keep public signatures, dependencies and stored data unchanged. Exclude work across separate schema boundaries to remove repeated predicates, new template slot syntax, and general protection against throwing getters or proxies.

## R1. Preserve object keys

As a caller who parses JSON, I want an accepted key to remain data so that it cannot change the output's prototype.

1. WHEN a parser accepts an own `__proto__` field in a declared struct or a record, THEN it SHALL return that key as an enumerable, writable, configurable own data property with the parsed value and keep `Object.prototype` as the output prototype.
2. WHEN the field contains `{ admin: true }`, THEN the output SHALL NOT inherit `admin` from it. Declared keys SHALL NOT count as unexpected or pass through a second index rule.
3. WHEN the value fails its schema, THEN the parser SHALL report the normal key error. It SHALL preserve ordinary and symbol keys under the existing rules.

## R2. Run consecutive filters and brands once

As a schema author, I want to compose filters and brands without doubling the work at each step.

1. WHEN encoding through consecutive refinement or validation nodes, THEN the encoder SHALL first validate the decoded form of the underlying schema, then run each reached predicate occurrence once from inner to outer. Twelve successful filters SHALL make twelve calls. Reusing a predicate in two positions counts as two occurrences.
2. IF the decoded form fails, THEN no wrapper predicate SHALL run. IF a wrapper fails, THEN no outer wrapper or underlying encoding step SHALL run. The encoder SHALL preserve the failing predicate's error and the existing `allErrors` behavior within a validation node.
3. WHEN the chain succeeds, THEN the encoder SHALL invoke the underlying encoder once and return its result, including any failure. Decoding SHALL retain its existing behavior. The guarantee stops at the first node that is neither a refinement nor a validation.

## R3. Reject malformed union tags without coercing objects

As a caller, I want a malformed tag to produce a normal result instead of an exception.

1. WHEN a tag is outside the supported literal types, THEN parsers and guards SHALL skip that lookup without converting the value to text. They SHALL still try other eligible members, including fallback members.
2. IF no member accepts the input, THEN parsing SHALL return a failure and the guard SHALL return `false`. IF a fallback accepts it, THEN that member SHALL succeed. This includes `{ kind: { toString: 0 } }`.

## R4. Support reserved names in unions

As a schema author, I want to use valid property names and tag values without collisions with inherited properties.

1. WHEN a union uses `constructor` as a field name or `__proto__` as a literal value, THEN parser and guard construction SHALL succeed. Matching values SHALL reach their member and nonmatching values SHALL NOT match by inheritance.
2. WHEN different literal types share a text representation, THEN the selected member SHALL still match the actual literal type and value.

## R5. Match fixed template text literally

As a schema author, I want punctuation in fixed text to match that punctuation only.

1. WHEN the template head or any fixed text after a slot contains regular expression characters, THEN parsing and guards SHALL treat those characters literally. A fixed `[` SHALL compile, and a `.com` suffix SHALL reject `Xcom` in its place.
2. WHEN a template includes string or number slots, THEN the existing slot rules and whole-input match SHALL remain in effect.

## R6. Skip ignored tuple elements

As a caller, I want a fixed tuple parser to ignore extra elements without reading them.

1. WHEN `isUnexpectedAllowed` is true and a tuple has no rest element, THEN the parser SHALL return only the parsed tuple elements on success. It SHALL NOT read extra elements or construct errors for them.
2. OTHERWISE the parser SHALL retain the existing first-error and `allErrors` behavior for unexpected indices and parse rest elements as before. Missing and invalid declared elements SHALL still fail in either mode.

## R7. Reject null and undefined for empty structs

As a caller, I want the empty struct to accept only non-nullish values.

1. WHEN a type literal has no declared fields or index rules, THEN both parser directions SHALL fail on `null` and `undefined`, and the guard SHALL return `false`.
2. WHEN any other value reaches that empty type literal, THEN the parser SHALL return it unchanged and the guard SHALL return `true`.
