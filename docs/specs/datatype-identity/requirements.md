# Requirements: Datatype identity and observable delivery

Status: Approved scope. Planning only. [Design](./design.md) · [Tasks](./tasks.md)

## Scope

Address findings 1–5 from the class and TypeId review. A guard is a predicate that tells TypeScript which operations a value supports. A marker is a symbol property that identifies a family of values. Object spread copies enumerable own properties but drops the original prototype. A copy can therefore keep a marker but lose the operations that the guard promises.

Cover all public class-backed TypeId guards in `packages/*/src` where an ordinary spread copy loses required behavior. Include every producer of a selected marker, even if one variant only stores data. Include the separate CaseClass correction, observable delivery change and handoff conversion below. Keep independent data-only families, intentional plain records, arrays and unguarded markers unchanged outside these explicit changes.

## R1. Case class contracts

As a TypeScript caller, I want a successful guard to describe an instance rather than a constructor.

1. When `isCaseClass` receives a case instance, including an empty or tagged instance, it shall recognize its inherited list of string keys and narrow to `CaseArgs`, not `CaseConstructor`.
2. If the input is a constructor, a spread copy, a value without that list, an own marker or an invalid key list, the guard shall return false.
3. The `CaseConstructor` type shall not promise a static key list. Construction and `copy` shall retain their existing contracts and behavior.

## R2. Public identity

As a library consumer, I want guards to accept compatible objects across loaded copies of fncts and reject accidental copies that lost behavior.

1. When a genuine instance, subclass or shared protocol implementation comes from an updated copy, the corresponding guard shall accept it without requiring the same constructor. Each migrated marker shall be a prototype getter that returns the same registered symbol as before.
2. If the input is null, a primitive, a spread copy, an unrelated object, an object with the wrong inherited marker value or an object with its own marker, the migrated guard shall return false. This includes old own-field layouts and own properties that hide a valid inherited marker.
3. When a class carries multiple selected identities, it shall retain each identity. In particular, all existing IO producers shall pass `isIO` and subscribers shall retain both subscriber and subscription identity.
4. The migration shall preserve public symbol keys, type parameters, TypeScript Plus operations and required instance behavior. It shall leave independent data-only guards and non-class representations outside the migration unchanged.

## R3. Observable recognition and delivery

As an observable consumer, I want a source from another updated copy to retain its identity and deliver all queued values before it ends.

1. When the inherited marker is correct and `subscribe` and `provideEnvironment` are callable, `isObservable` shall accept the source and `Observable.from` shall return it unchanged before iterable conversion. If either method is not callable, the guard shall return false. Other input conversions shall keep their order and behavior.
2. When an async iterator has queued values, sequential `next()` calls shall deliver each value once in emission order before completion or failure. When the queue is empty, the iterator shall report completion or reject with the original cause, as applicable. If a single `next()` is waiting, the next value shall resolve it, failure shall reject it with the original cause, and completion without another value shall resolve it immediately with `{ done: true, value: undefined }`.

## R4. Handoff records

As a stream maintainer, I want internal states and signals to use their existing tags without runtime brands or constructors.

1. The two states and three signals shall be typed plain records with their existing tags and payloads. The module shall remove the five variant constructors and the four handoff symbol exports. It shall retain the `Handoff` class, state and signal unions, signal factories and matching API.
2. When producers and consumers offer, take or poll, they shall retain the existing wait, wake-up, value and empty-result behavior. When a caller matches a signal, it shall receive the original payload in the corresponding branch.

## R5. Evidence and boundaries

As a maintainer, I want guard coverage and one example of a real failure across copies.

1. Each changed guard shall have positive and negative tests for its applicable R1–R3 cases. Tests shall cover the corrected CaseClass types and shared identities.
2. One integration example shall use distinct updated Observable constructors, preserve reference identity through `from` and consume a synchronous burst before completion. An iterator unit test shall cover values before failure.
3. The work shall not add further integration scenarios, an iterator redesign, a general class rewrite, a benchmark target or protection against deliberate impersonation. The guards are not validators for untrusted data.

Consumers that exchange migrated objects must update together. Direct imports of the removed handoff runtime exports break. No stored data migration is part of this work.
