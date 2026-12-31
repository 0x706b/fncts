# Requirements Document: Semaphore Rewrite

## Overview

This specification defines the rewrite of `Semaphore` in `@fncts/io` as a port of ZIO PR 11872 ("Perf: Rewrite Semaphore with an atomic counter and a list of waiting fibers"). The new implementation replaces the `Ref`, `Future`, and `ImmutableQueue` state representation with a numeric permit counter and a doubly-linked list of waiting fibers. Because JavaScript runs fibers cooperatively on a single thread, the design uses plain mutable fields instead of JVM locks and atomic classes while preserving the same fairness, interruption, and scoped acquisition behavior.

## User Roles

- Library consumer: calls `Semaphore` constructors and methods in `@fncts/io` applications or downstream packages.
- Internal caller: uses `Semaphore.make`, `Semaphore.unsafeMake`, `Semaphore(n)`, `withPermit`, or `withPermits` inside `@fncts/io` (`Ref.Synchronized`, `SubscriptionRef`, `RefSubject`, `Stream`, `Channel`, and `Push`).
- Maintainer: updates and tests `@fncts/io` without changing unrelated concurrency primitives.

## Requirements

### R1: Permit Acquisition and Release

User Story: As a library consumer, I want to run effects while holding one or more permits, so that I can limit concurrent access with minimal overhead when no fiber waits.

Acceptance Criteria:
1. WHEN a fiber calls `withPermit(io)` THEN `Semaphore` SHALL delegate to `withPermits(1)(io)`.
2. WHEN a fiber calls `withPermits(n)(io)` AND `n > 0` AND at least `n` permits are free AND no fiber waits THEN `Semaphore` SHALL decrement the free counter by `n` without allocating a waiter node and run `io`.
3. WHEN `io` succeeds, fails, halts, or is interrupted after acquiring `n` permits THEN `Semaphore` SHALL release `n` permits once.
4. WHEN a fiber calls `tryWithPermit(io)` THEN `Semaphore` SHALL delegate to `tryWithPermits(1)(io)`.
5. WHEN a fiber calls `tryWithPermits(n)(io)` AND `n > 0` AND at least `n` permits are free AND no fiber waits THEN `Semaphore` SHALL acquire `n` permits without allocating a waiter node, run `io`, release `n` permits on completion or failure, and return `Just(result)`.
6. WHEN a fiber calls `tryWithPermits(n)(io)` AND `n > 0` AND either fewer than `n` permits are free or at least one fiber waits THEN `Semaphore` SHALL NOT queue the fiber, SHALL NOT run `io`, and SHALL return `Nothing()`.
7. WHEN a fiber calls `withPermits(0)(io)` or `tryWithPermits(0)(io)` THEN `Semaphore` SHALL run `io` immediately without waiting, even when no permits are free (and `tryWithPermits(0)(io)` SHALL return `Just(result)`).
8. WHEN a fiber calls `withPermits(n)(io)` or `tryWithPermits(n)(io)` AND `n < 0` THEN `Semaphore` SHALL halt with `IllegalArgumentError` and SHALL leave the permit count unchanged.

Edge Cases:
- Acquiring and releasing permits must run inside an uninterruptible region so that interruption cannot skip permit release after acquisition.
- Releasing permits when `io` fails or halts must preserve the original failure cause.

### R2: First-In, First-Out Fairness

User Story: As a library consumer, I want waiting fibers to receive permits in arrival order, so that large permit requests do not starve behind smaller later requests.

Acceptance Criteria:
1. WHEN a fiber requests `n > 0` permits AND fewer than `n` permits are free AND no fiber waits THEN `Semaphore` SHALL transfer all free permits into partial ownership for that head waiter, set the free counter to `0`, and append the waiter to the tail of the list with `missing = n - taken`.
2. WHEN a fiber requests `n > 0` permits AND at least one fiber already waits THEN `Semaphore` SHALL append the new waiter to the tail of the list with `missing = n`.
3. WHEN at least one fiber waits THEN `available()` SHALL return `0`, `tryWithPermits(n)(io)` for `n > 0` SHALL return `Nothing()`, and no later request SHALL bypass earlier waiters.
4. WHEN permits are released while waiters exist THEN `Semaphore` SHALL apply those permits strictly from the head of the list forward, waking each waiter whose `missing` count reaches `0` in arrival order.
5. WHEN a waiter requests more permits than the semaphore capacity THEN that waiter SHALL wait at the queue position where it arrived and block later requests until it is interrupted or enough permits are released.
6. WHEN all waiters have been removed from the list THEN any leftover released permits SHALL be added to the free counter.

Edge Cases:
- Only the fiber at the head of the waiter list can hold partial permits (`requested - missing > 0`).
- If a release empties the waiter list with leftover permits `left`, the free counter becomes `left`, not the initial `permits` value. This fixes the existing `releaseN` bug in `packages/io/src/Semaphore/definition.ts`.

### R3: Inspection

User Story: As a library consumer, I want to inspect free permits and waiting fiber counts, so that I can observe semaphore contention and test concurrency invariants.

Acceptance Criteria:
1. WHEN a fiber calls `available(__tsplusTrace?: string)` AND no fiber waits THEN `Semaphore` SHALL return `free + shortage`, where `shortage` is `Math.min(initialPermits, 0)`.
2. WHEN a fiber calls `available(__tsplusTrace?: string)` AND at least one fiber waits THEN `Semaphore` SHALL return `0`.
3. WHEN a fiber calls `awaiting(__tsplusTrace?: string)` THEN `Semaphore` SHALL return the exact current number of queued waiting fibers in constant time.

Edge Cases:
- Creating a semaphore with negative initial permits (for example `-1`) leaves `free = 0` and `shortage = -1`. When no fiber waits, `available()` returns `-1` and requests for positive permits wait.

### R4: Interruption and Waiter Removal

User Story: As a library consumer, I want interrupted waiters to leave the queue promptly and return any permits they held, so that interruption never loses permits or stalls other waiters.

Acceptance Criteria:
1. WHEN a queued waiter is interrupted or stops waiting THEN `Semaphore` SHALL unlink it from the doubly-linked list in constant time and decrement the waiter count by `1`.
2. WHEN a queued head waiter leaves AND it held partial permits (`requested - missing > 0`) THEN `Semaphore` SHALL hand those permits to subsequent waiters in order, or add any remainder to the free counter if the list becomes empty.
3. WHEN a non-head waiter leaves THEN `Semaphore` SHALL unlink it without granting any permits to the head waiter or changing the free counter.
4. WHEN a waiter has already been unlinked and granted all its permits AND it is interrupted before its effect finishes (including right as it resumes) THEN `Semaphore` SHALL release all `requested` permits once and SHALL NOT execute the body effect if interruption occurred during the wait.
5. WHEN `leave(waiter)` is called more than once for the same waiter THEN subsequent calls SHALL do nothing and SHALL NOT release permits again.

Edge Cases:
- A waiter that fails, halts, or is interrupted inside `io` after acquiring permits through waiting must release its permits exactly once.
- When `grant(waiter)` runs after the waiter already left due to interruption or scope close, `grant` must leave the interruption state intact.

### R5: Scoped Permit Acquisition

User Story: As a library consumer, I want scoped permit acquisition that matches ZIO's signature and handles scope close safely while waiting, so that permits do not leak and closed scopes do not leave fibers stuck waiting.

Acceptance Criteria:
1. WHEN a fiber calls `withPermitScoped(__tsplusTrace?: string)` THEN `Semaphore` SHALL return `IO<Scope, never, void>` by delegating to `withPermitsScoped(1, __tsplusTrace)`.
2. WHEN a fiber calls `withPermitsScoped(n, __tsplusTrace?: string)` AND `n === 0` THEN `Semaphore` SHALL return `IO.unit`.
3. WHEN a fiber calls `withPermitsScoped(n, __tsplusTrace?: string)` AND `n < 0` THEN `Semaphore` SHALL halt with `IllegalArgumentError` and SHALL leave the permit count unchanged.
4. WHEN a fiber calls `withPermitsScoped(n, __tsplusTrace?: string)` AND `n > 0` AND permits are acquired immediately THEN `Semaphore` SHALL register a finalizer on the current `Scope` that releases `n` permits when the scope closes.
5. WHEN a fiber calls `withPermitsScoped(n, __tsplusTrace?: string)` AND `n > 0` AND the fiber must wait THEN `Semaphore` SHALL register a scope finalizer before waiting that reads the closing fiber ID, calls `leave(waiter)`, and calls `interruptWait(waiter, closerId)`.
6. IF the scope closes while a fiber waits in `withPermitsScoped` (even inside an uninterruptible region) THEN the wait SHALL end immediately with interruption as the closing fiber ID, the fiber SHALL hold no permits, and other waiting fibers SHALL remain unaffected.
7. IF the waiting fiber is interrupted or times out while its scope remains open THEN `Semaphore` SHALL call `leave(waiter)` immediately and clear the waiter's stored callback reference (setting `waiter.state` to `IO.unit`) so that the finalizer retained by the open scope does not keep the fiber alive.
8. WHEN a fiber in `withPermitsScoped` acquires its permits after waiting and later its scope closes THEN the scope finalizer SHALL release all `n` permits once.

Edge Cases:
- Closing a scope concurrently with a release waking the waiter and neighboring waiters must not lose or double-release any permit or leave any fiber suspended indefinitely.
- Closing a scope as a fiber begins waiting (before `await` suspends) must cause `await` to return the interruption effect synchronously instead of suspending.

### R6: Boundary Values and Concurrency Invariants

User Story: As a library consumer, I want `Semaphore` to stay accurate under boundary values and heavy contention, so that applications never overflow, deadlock, or exceed permit capacity.

Acceptance Criteria:
1. WHEN a semaphore is created with a negative permit count `p < 0` THEN `available()` SHALL return `p` while no fiber waits, positive requests SHALL wait, and interrupting a waiter SHALL leave `available()` equal to `p`.
2. WHEN a semaphore is created with `Number.MAX_SAFE_INTEGER` permits THEN holding, waiting for, and releasing `Number.MAX_SAFE_INTEGER` permits SHALL produce `available() === 0` while held and `available() === Number.MAX_SAFE_INTEGER` after release.
3. WHEN multiple fibers contend concurrently for varying permit counts up to capacity `C` THEN the number of permits held simultaneously SHALL never exceed `C`, and after all fibers finish, `available()` SHALL equal `C` and `awaiting()` SHALL equal `0`.
4. WHEN fibers repeatedly acquire and release a permit under contention THEN no fiber SHALL miss a wakeup or deadlock.

Edge Cases:
- Permit counts are assumed to be finite integers within JavaScript safe integer bounds (`Number.MAX_SAFE_INTEGER`). Non-integer and `NaN` values are out of scope, matching the existing implementation.

### R7: Public API Cleanup and Compatibility

User Story: As a maintainer, I want unused legacy internals removed while keeping active callers working, so that the `Semaphore` surface stays small and matches ZIO PR 11872.

Acceptance Criteria:
1. The rewrite SHALL remove `ref`, `Reservation`, `reserve`, `tryReserve`, `restore`, and `releaseN` from `Semaphore`.
2. The file `packages/io/src/Semaphore/Reservation.ts` SHALL be deleted, and `packages/io/src/Semaphore.ts` SHALL be updated so it no longer exports `Reservation.js`.
3. `Semaphore.make`, `Semaphore.unsafeMake`, `Semaphore(n)`, `available`, `withPermit`, `withPermits`, `tryWithPermit`, and `tryWithPermits` SHALL preserve their existing signatures so that internal callers (`Ref.Synchronized`, `SubscriptionRef`, `RefSubject`, `Stream`, `Channel`, and `Push`) continue to compile and work without changes.

## Non-Functional Requirements

- Time complexity: uncontended acquire, uncontended release, `available()`, `awaiting()`, waiter append, and waiter unlink must all run in O(1) time.
- Allocation: uncontended `withPermit`, `withPermits`, `tryWithPermit`, `tryWithPermits`, `withPermitScoped`, and `withPermitsScoped` must not allocate a waiter node. Single-permit `withPermit` release handlers must reuse cached closures.
- Runtime compatibility: the code must pass `@fncts/io` TypeScript build, pack build, lint, and Vitest test runs.

## Settled User Decisions

1. Remove `ref`, `Reservation`, `reserve`, `tryReserve`, `restore`, and `releaseN` instead of keeping compatibility shims. None of these are used inside this repository.
2. Align `withPermitsScoped(n)` and `withPermitScoped` with ZIO so they take no `io` argument and return `IO<Scope, never, void>`. No internal callers use them.
3. Add `awaiting(__tsplusTrace?: string): UIO<number>` matching the method style of `available(__tsplusTrace?: string): UIO<number>`.

## Explicit Exclusions

- Do not modify `TSemaphore` or any other concurrency primitive.
- Do not add JMH or JavaScript benchmark suites.
- Do not add JVM-specific garbage collection tests (such as `WeakReference` with `System.gc()`).
- Do not modify internal callers (`Ref.Synchronized`, `SubscriptionRef`, `RefSubject`, `Stream`, `Channel`, and `Push`).

## Validation Commands

After implementation, run these commands in order:

1. `pnpm build`
2. `pnpm build-pack && CI=1 pnpm --filter @fncts/io test run`
3. `pnpm --filter @fncts/io lint`
