# Non-pipeable typeclass operations

## 1. Requirements

### Goal

As a library maintainer, I want typeclass operations to accept their operands in one call so that their contracts match the repository’s existing non-pipeable typeclass conventions.

### Acceptance criteria

**R1. Operation signatures**

The typeclasses shall expose these contracts:

```ts
export interface Eq<A> {
  readonly equals: (x: A, y: A) => boolean;
}

export interface Ord<A> extends Eq<A> {
  readonly compare: (x: A, y: A) => Ordering;
}

export interface Closure<A> {
  readonly combine: (x: A, y: A) => A;
}
```

**R2. Operand order**

When an existing call uses `operation(y)(x)`, its migrated equivalent shall use `operation(x, y)` and preserve its result. This applies to equality, ordering, and combination, including operations extracted into local variables or passed as callbacks.

**R3. Instances and inheritance**

When an instance implements or inherits an affected operation, it shall use the new contract. This includes `HashEq`, `Semigroup`, `Monoid`, primitive instances, collection instances, and lazy and structural derivations.

**R4. Repository consumers**

When repository code consumes an affected operation, it shall use the new contract. Existing collection, schema, effect, observable, and testing behavior shall remain unchanged except where the signature change directly resolves a calling-convention mismatch.

**R5. Helper compatibility**

When callers use typeclass helpers, their existing calling conventions and annotations shall remain available. This includes `Eq.contramap`, `Eq.intersection`, `Ord.contramap`, and the curried functions returned by `Ord.min` and `Ord.max`.

**R6. Breaking change**

The affected operations shall not provide compatibility overloads or runtime dispatch for the old curried form. External custom instances and callers must migrate.

**R7. Validation**

The repository build and tests for affected packages shall pass. Regression tests shall demonstrate operand order, derivation behavior, and integration with consumers that accept callbacks.

### Exclusions

This change does not convert pipeable helper APIs, change typeclass laws, fix unrelated defects, add dependencies, modify the compiler, or change stored data or configuration.

## 2. Design

### Existing structure

The root contracts are defined in:

| File | Operation |
|---|---|
| `packages/base/src/data/Eq/definition.ts` | `Eq.equals` |
| `packages/base/src/data/Ord/definition.ts` | `Ord.compare` |
| `packages/base/src/typeclass/Closure.ts` | `Closure.combine` |

`Ord` and `HashEq` inherit from `Eq`. `Semigroup` inherits from `Closure`, and `Monoid` inherits from `Semigroup`.

Other typeclasses already use non-pipeable operations. For example, `Functor.map` takes `(fa, f)`.

### Selected approach

Replace the root contracts directly. Update implementations and consumers without introducing a compatibility layer or a new abstraction.

Use left-to-right operand order:

```ts
// Before
const equals = E.equals(right)(left);
const order = O.compare(right)(left);
const combined = S.combine(right)(left);

// After
const equals = E.equals(left, right);
const order = O.compare(left, right);
const combined = S.combine(left, right);
```

Do not mechanically merge argument lists. The previous outer argument represents the right operand.

### Instances and derivations

Update the implementations under these existing paths:

- `packages/base/src/data/Eq/`
- `packages/base/src/data/Ord/`
- `packages/base/src/data/HashEq.ts`
- `packages/base/src/data/number/instances.ts`
- `packages/base/src/data/string/instances.ts`
- `packages/base/src/typeclass/Semigroup/`
- `packages/base/src/typeclass/Monoid.ts`
- Other data and collection instance files that implement the affected contracts.

Preserve lazy initialization, caching, short-circuit behavior, and the selection order used by composite instances.

### Helper boundaries

Keep helper signatures and annotations unchanged. Update only their operation implementations and internal calls.

`packages/base/src/typeclass/Semigroup/api.ts` currently assigns `O.min` and `O.max` directly to `combine`. Replace those assignments with adapters:

```ts
combine: (x, y) => O.min(y)(x)
```

Use the equivalent adapter for `max`. This preserves the existing helper API.

### Consumers

Trace direct calls, extracted operations, aliases, and callback assignments throughout `packages/`.

Pay particular attention to:

- Collections, including `SortedMap`, which stores comparison and combination operations in local variables.
- `Foldable.foldMap`, `FoldableWithIndex.foldMapWithIndex`, and `Semialign.alignCombine`.
- `packages/schema/src/Eq.ts`, including derived and recursive schema equality.
- `packages/test/src/control/TestClock/definition.ts`, which compares scheduled times.
- `packages/observable/src/Observable/api.ts`, where `uniqueUntilChanged` accepts either an `Eq` instance or a binary callback.

Use receiver types to distinguish these operations from unrelated methods with the same names. Do not change `Hashable.combine`, `Symbol.equals`, or unrelated instance methods.

### Local changes and compatibility

At the time of design, the working tree contains changes in:

- `packages/base/src/typeclass/Foldable.ts`
- `packages/base/src/typeclass/FoldableWithIndex.ts`
- `packages/base/src/typeclass/Traversable.ts`

Preserve those changes. Restrict edits in these files to affected operation calls. Inspect the working tree again before implementation to identify any additional local changes.

Keep existing exports and module paths. No new barrel file or configuration change is required.

## 3. Implementation tasks

- [x] **1. Convert the operation contracts and instances.**
  - Change `Eq.equals`, `Ord.compare`, and `Closure.combine`.
  - Migrate primitive, inherited, collection, and derived instances.
  - Preserve operand order and lazy behavior.
  - _Requirements: R1, R2, R3, R6._

- [x] **2. Migrate helpers internally and update consumers.**
  - Preserve public helper signatures and annotations.
  - Add the `Semigroup.min/max` adapters.
  - Trace direct calls, extracted functions, and callback references across packages.
  - Preserve local changes and leave unrelated same-name methods untouched.
  - _Requirements: R2, R4, R5._

- [x] **3. Add and migrate regression tests.**
  - Add `packages/base/test/typeclass/operations.test.ts`.
  - Test direct binary calls and noncommutative string combination.
  - Test comparison direction, ordering composition, and `Semigroup.min/max`.
  - Cover lazy and structural derivations.
  - Migrate existing collection tests that call curried operations.
  - Cover Observable equality overloads and run existing schema equality tests.
  - Follow the base package’s `suite` and `.assert()` conventions.
  - _Requirements: R1–R7._

- [x] **4. Validate the complete migration.**
  - Review remaining references for missed aliases or old operation contracts.
  - Run the build, then package builds and affected tests.
  - Record failures and distinguish pre-existing failures from regressions.
  - _Requirements: R7._

## 4. Validation commands

Run these commands in order:

```sh
pnpm build
pnpm build-pack && CI=1 pnpm -r \
  --filter @fncts/base \
  --filter @fncts/schema \
  --filter @fncts/io \
  --filter @fncts/observable \
  --filter @fncts/test \
  test run
```

If implementation identifies another affected package, include its tests.

## 5. Risks

Reversed operands can silently change sorting and noncommutative combination. Extracted functions can conceal old calling conventions. Tests must cover both cases.

This is a breaking API change. No stored-data migration is needed, but external callers and custom instances require source changes.

## 6. Status

This document records the proposed implementation plan and the agreed API scope. Implementation and validation have not started. Writing this spec does not authorize implementation.
