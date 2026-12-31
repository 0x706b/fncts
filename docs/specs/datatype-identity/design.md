# Design: Datatype identity and observable delivery

Status: Planning only. [Requirements](./requirements.md) · [Tasks](./tasks.md)

## D1. Correct the instance predicate (R1)

In `packages/base/src/data/CaseClass.ts`, the getter returns the keys of the instance arguments. The constructor has no matching static field. Remove that member from `CaseConstructor`, not from `CaseArgs`. Retain the generic construct signature, `Copy` and `Tagged`. Change `isCaseClass(u: unknown)` to narrow to `CaseArgs`. Require a non-null object, no own `CaseClassTypeId`, and an inherited array whose entries are strings. Accept an empty array. Do not compare the array to the symbol. Do not add a constructor guard.

## D2. Select and migrate whole marker families (R2)

Start with public predicates in `packages/*/src`, including package subpaths and exported aliases. Trace each predicate to its marker and all implementations. Search for symbol registrations as well as local identifiers because packages can declare the same key separately. Inspect subclasses, inherited operations and callers that clone or assign fields. Record the guard, lost operation, producers, callers and test location for each selected family in the implementation work notes. Record why borderline families stay out. Finish the inventory before changing shared producers.

Select a family if a spread copy passes its current guard but loses a required method, accessor, iterator, error behavior or symbol operation such as equality. A standalone TypeScript Plus extension that only reads copied data does not count. Include every class producer of a selected marker. Do not migrate a different marker merely because it occurs in the same class. Leave data-only `These` and `Schema`, the array marker in `base/src/data/Zipped.ts` and unrelated unguarded fields alone. If a selected marker also requires an intentional own-branded plain object, stop and resolve the conflict before changing that contract.

Starting points below are relative to `packages/`. The inventory applies the rule beyond these examples.

| Area | Definitions and dependencies |
| --- | --- |
| Base | Inspect `base/src/collection/immutable/*/definition.ts` including List, Conc, HashMap and HashSet, `base/src/control/Pure/definition.ts` and `base/src/data/**` including exceptions. Both `Cons` and `Nil` provide iteration. List and HashMap diff and equality rely on the guards. |
| IO protocol | Migrate `IO` and `IOPrimitive` in `io/src/IO/definition.ts`, inherited implementations such as `External`, `io/src/STM/definition.ts` and the `IOTypeId` producers in `base/src/data/{Maybe,Either,Exit,Tag}/definition.ts`. Include both Exit variants. Keep `fncts.io.IO`, opcodes and variance declarations. Do not add a base dependency on IO. |
| Other IO | Inspect `io/src/Fiber/{definition,FiberRuntime}.ts` together for synthetic and runtime fibers. Inspect FiberRef, Channel, STM exception and TExit guards separately. |
| Observable | Inspect `observable/src/{Subscription,Subscriber,Scheduler}.ts` and `observable/src/Observable/definition.ts`. A subscriber inherits the subscription marker and supplies its own subscriber marker on its prototype. |
| Other packages | Inspect `http/src/{Headers,Socket}.ts`, `http/src/ServerResponse/definition.ts`, `schema/src/{AST,ASTAnnotation}.ts` and guards in `test/src/{control,data}`. Apply the same behavior test rather than migrating by file name. |

Replace each constant own field with a getter such as `get [ListTypeId](): ListTypeId { return ListTypeId }`. Preserve symbol exports, annotations and public types. Define a getter once on the common base where one exists. Remove any overriding instance writes for that marker. Do not replace classes with factories or change constructor arguments. A getter shares the marker across instances and object spread omits it. A hidden own property still costs per-instance storage. Constructor identity would reject other loaded copies.

Use the existing object test, reject own markers with `Object.prototype.hasOwnProperty.call(u, key)`, then require `u[key] === key` for constant markers. `hasProperty` in `base/src/util/predicates.ts` only tests presence. Use a shared predicate alongside it for this repeated constant-marker rule, following the existing base import pattern. Keep CaseClass separate. This rule requires inheritance and the right value, not a particular getter function identity. It does not authenticate the object or defend against hostile accessors or proxies. Do not use it to validate external data.

## D3. Keep observable identity and emission order (R2, R3)

In `packages/observable/src/Observable/definition.ts`, combine the marker rule with callable `subscribe` and `provideEnvironment` tests. In `Observable/api.ts`, import `isObservable` from the definition module and replace the initial `instanceof Observable` branch in `from`. Keep the same return signature and preserve the input reference and generic parameters. Leave the remaining branches in place, including the separate subscribable fallback. A failed guard does not guarantee that `from` rejects the input.

An observable also implements asynchronous iteration. The old constructor test can send another copy through `fromAsyncIterable` instead of returning it directly. Separately, `Symbol.asyncIterator` currently tests failure and completion before reading its queue. In `next`, first remove and return the oldest queued item if the queue is nonempty. Then reject with the recorded cause or return the completed result. Otherwise wait for a notification. Keep the queue length test so `undefined` is a valid value.

Completion currently only sets `done`, so a waiting read can hang. Store a resolver for an iterator result instead of a raw value. For a single waiting read, take and clear both callbacks synchronously before settlement. A value resolves it with `{ done: false, value }`, completion sets `done` and resolves it with `{ done: true, value: undefined }`, and failure records the cause and rejects it with that cause. Remove the later promise conversion that wraps every result as a value. Subsequent synchronous notifications must see no waiting read and use the queue or terminal state. Do not change concurrency, cancellation, subscription cleanup or scheduling semantics.

## D4. Replace handoff variants (R4)

In `packages/io/src/Stream/internal/Handoff.ts`, retain the five variant names as exported types with readonly fields. Keep the existing enum members as literal `_tag` types. Retain `State<A>`, `HandoffSignal<E, A>`, the companion and TypeScript Plus annotations. Remove runtime constructors for these records and the value and type declarations for `StateTypeId`, `HandoffSignalTypeId`, `HaltTypeId` and `EndTypeId` where present.

| Variant | Payload apart from `_tag` |
| --- | --- |
| `Empty` | `notifyConsumer: Future<never, void>` |
| `Full<A>` | `a: A`, `notifyProducer: Future<never, void>` |
| `Emit<A>` | `els: Conc<A>` |
| `Halt<E>` | `error: Cause<E>` |
| `End` | `reason: SinkEndReason` |

Use typed literals in `make`, `offer`, `take` and `poll`. Preserve the initial empty state. An offer to an empty handoff wakes the consumer and waits for acknowledgment. An offer to a full handoff waits and retries. A take or poll of a full handoff wakes the producer and installs a new empty state. On empty, take waits and retries while poll returns `Nothing`. Keep `Ref.modify`, futures and operation order intact. Return literals from `emit`, `halt` and `end`. Keep `matchSignal` and its payload dispatch. Inspect callers in `Stream/api.ts` and `Stream/internal/DebounceState.ts`. They use the factories or types. The package wildcard export allows direct imports, so removing runtime names is a breaking change even under `internal/`.

## D5. Tests and compatibility (R1–R5)

Use existing package test conventions. Extend `packages/base/test/collection/immutable/list.test.ts`, `packages/base/test/data/either.test.ts`, `packages/observable/test/observable.test.ts` and the nearest suites for other guards. Add focused sibling unit tests where no suite exists.

- For R1, exercise empty, populated and tagged instances, the constructor, a spread copy, own keys and inherited invalid lists. Use type assertions to show that a narrowed unknown exposes `CaseArgs` but cannot be constructed, and that the constructor no longer promises the static marker. Retain construction and copy tests.
- For each R2 guard, use genuine producers, subclasses where applicable, a spread copy, a correct own marker on a plain object, a shadowing own marker, a wrong inherited marker, unrelated values, null and primitives. Use property descriptors for shadowing to avoid assignment to a getter. Exercise all IO producer groups, both subscriber identities and other shared implementations. For R3, also supply otherwise valid instances with each required method masked in turn.
- For the single integration example, load the updated observable module twice in the same symbol registry. Use isolated module evaluation or distinct built module entries. Assert the constructors differ and the foreign instance fails the local constructor test. Call local `from` with that instance. Assert reference equality, then read a synchronous burst including `undefined` in order and finally completion. Do not simulate a second copy with a subclass.
- For R3 unit coverage, queue multiple values then fail synchronously. Read the values and then assert rejection with the same cause. Cover empty completion. With a live source and one pending `next()`, complete without emitting a value and assert the completed result. Test direct rejection of a waiting read. For the waiting-value case, start `next()`, synchronously emit two values and fail before awaiting the read. Assert the first value, the queued second value and then rejection with the original cause. This catches callbacks cleared too late. Use no additional cross-package flow.
- For R4, inspect all changed state transitions and factory results against D4, search for stale runtime imports, compile the callers and run existing stream tests. Do not add another integration flow.

Run the repository build and affected tests in the order in [tasks](./tasks.md). Deploy cooperating copies together. Older own-field instances fail updated guards by design. No serialized data transformation, new dependency, performance threshold or global replacement of `instanceof` is part of this plan.
