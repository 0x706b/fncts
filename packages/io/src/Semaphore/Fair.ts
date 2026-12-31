import { IllegalArgumentError } from "@fncts/base/data/exceptions";
import { IOPrimitive, IOTag } from "@fncts/io/IO/definition";

import { Semaphore } from "./definition.js";

/**
 * Callback invoked by `FiberRuntime.initiateAsync` to resume a suspended waiter.
 */
type WaiterCallback = (effect: UIO<void>) => void;

/**
 * Sentinel stored in `Waiter.state` once all requested permits have been granted.
 */
const Granted = Symbol("Granted");

/**
 * Lifecycle state of a waiting fiber:
 * - `null`: queued and has not registered its async callback yet.
 * - `WaiterCallback`: suspended waiting for permits or interruption.
 * - `Granted`: all requested permits have been granted.
 * - `UIO<void>`: completed with an interruption effect, or cleared to `IO.unit`
 *   after completion so open scopes do not retain the fiber callback.
 */
type WaiterState = null | WaiterCallback | typeof Granted | UIO<void>;

/**
 * Intrusive doubly-linked list node representing a fiber waiting for permits.
 *
 * After being unlinked from the semaphore queue by `handOut`, the `next` pointer
 * is reused as a singly-linked list of waiters to wake via `wake`.
 */
class Waiter {
  /** Previous node in the waiter queue, or `null` if this node is the head or unlinked. */
  prev: Waiter | null = null;
  /** Next node in the waiter queue, or in the local wake list after unlinking. */
  next: Waiter | null = null;
  /** `true` while linked in the semaphore's FIFO queue; `false` after `unlink`. */
  queued = true;
  /** Guards `leave` so cleanup runs at most once per waiter. */
  hasLeft = false;
  /** Current suspension, grant, or interruption state of this waiter. */
  state: WaiterState = null;

  constructor(
    /** Total number of permits requested by the waiting fiber. */
    readonly requested: number,
    /** Number of permits still needed before this waiter can proceed. */
    public missing: number,
  ) {}
}

/**
 * Sentinel returned by `acquireOrWait` when permits were acquired immediately
 * without allocating a queue node.
 */
const Acquired = new Waiter(0, 0);

const blockingOnNone = () => FiberId.none;

function negativePermits(n: number, location: string): IllegalArgumentError {
  return new IllegalArgumentError(`Unexpected negative ${n} permits requested`, location);
}

/**
 * Fair FIFO `Semaphore` implementation backed by a numeric permit counter and
 * an intrusive doubly-linked list of waiting fibers.
 *
 * Because JavaScript executes fibers cooperatively on a single thread, synchronous
 * mutations on this class cannot interleave across fibers, so no locks or atomic
 * wrappers are required.
 *
 * Invariants:
 * - When `head !== null`: `free === 0`, `tail !== null`, and `waiters > 0`.
 * - When `head === null`: `tail === null`, `waiters === 0`, and `free >= 0`.
 * - Only `head` may hold partial permits (`requested - missing > 0`); every waiter
 *   behind `head` has `missing === requested`.
 * - If `head !== null`, `0 < head.missing <= head.requested`.
 *
 * Uncontended acquire, uncontended release, `available`, `awaiting`, queue append,
 * and queue unlink all run in O(1) time.
 */
export class Fair extends Semaphore {
  /** Free permits available when no fiber is waiting; always `0` while `head !== null`. */
  private free: number;
  /** Preserves negative initial permit counts (`Math.min(permits, 0)`) for `available`. */
  private readonly shortage: number;
  /** First waiting fiber in FIFO order, or `null` when no fiber is waiting. */
  private head: Waiter | null = null;
  /** Last waiting fiber in FIFO order, or `null` when no fiber is waiting. */
  private tail: Waiter | null = null;
  /** Exact count of queued waiters for O(1) `awaiting`. */
  private waiters = 0;
  /** Cached failure handler for single-permit acquisitions to avoid per-call closure allocation. */
  private readonly releaseOneAfterFailure: (cause: Cause<any>) => FIO<any, never>;
  /** Cached success handler for single-permit acquisitions to avoid per-call closure allocation. */
  private readonly releaseOneAfterSuccess: (a: any) => UIO<any>;

  /**
   * Creates a new fair semaphore initialized with the given number of permits.
   * Negative values are allowed and preserved in `shortage` so `available()`
   * reports the deficit while no fiber waits.
   */
  constructor(permits: number) {
    super();
    this.free                   = Math.max(permits, 0);
    this.shortage               = Math.min(permits, 0);
    this.releaseOneAfterFailure = (cause) => {
      this.release(1);
      return IO.failCauseNow(cause);
    };
    this.releaseOneAfterSuccess = (a) => {
      this.release(1);
      return IO.succeedNow(a);
    };
  }

  /**
   * Returns the number of currently available permits, or `0` when at least one
   * fiber is waiting. When no fiber waits, returns `free + shortage`.
   */
  available(__tsplusTrace?: string): UIO<number> {
    return IO.succeed(() => (this.head !== null ? 0 : this.free + this.shortage));
  }

  /**
   * Returns the exact number of fibers currently queued waiting for permits in O(1) time.
   */
  awaiting(__tsplusTrace?: string): UIO<number> {
    return IO.succeed(() => this.waiters);
  }

  /**
   * Attempts to acquire `permits` without waiting. Runs `io` and returns `Just(result)`
   * if acquired (or if `permits === 0`), returns `Nothing()` if insufficient permits are
   * free or any fiber is waiting, and halts with `IllegalArgumentError` if `permits < 0`.
   */
  tryWithPermits(permits: number): <R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string) => IO<R, E, Maybe<A>> {
    return <R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string): IO<R, E, Maybe<A>> => {
      if (permits > 0) {
        return IO.uninterruptibleMask((restore) =>
          this.tryAcquire(permits) ? this.runThenRelease(permits, restore(io.asJust)) : IO.nothing,
        );
      } else if (permits === 0) {
        return io.asJust;
      } else {
        return IO.halt(negativePermits(permits, "Semaphore.tryWithPermits"));
      }
    };
  }

  /**
   * Runs `io` while holding `permits`, waiting in FIFO order if they cannot be
   * acquired immediately. Releases permits once on success, failure, defect, or
   * interruption. Runs immediately for `permits === 0` and halts with
   * `IllegalArgumentError` for `permits < 0`.
   */
  withPermits(permits: number): <R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string) => IO<R, E, A> {
    return <R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string): IO<R, E, A> => {
      if (permits > 0) {
        return IO.uninterruptibleMask((restore) => {
          const waiter = this.acquireOrWait(permits);
          if (waiter === Acquired) {
            return this.runThenRelease(permits, restore(io));
          }
          return restore(this.await(waiter).flatMap(() => io)).matchCauseIO((cause) => {
            this.leave(waiter);
            return IO.failCauseNow(cause);
          }, this.releaseAfterSuccess<A>(permits));
        });
      } else if (permits === 0) {
        return io;
      } else {
        return IO.halt(negativePermits(permits, "Semaphore.withPermits"));
      }
    };
  }

  /**
   * Acquires `permits` for the lifetime of the current `Scope`, registering a
   * finalizer to release them when the scope closes.
   *
   * On the waiting path, a finalizer is registered before suspending so closing
   * the scope promptly removes the waiter and interrupts it with the closer's
   * fiber ID—even inside an uninterruptible region or during the grant-to-resume
   * window. On completion, `waiter.state` is cleared to `IO.unit` so an open scope
   * does not retain the fiber callback.
   */
  withPermitsScoped(permits: number, __tsplusTrace?: string): IO<Scope, never, void> {
    if (permits > 0) {
      return IO.uninterruptibleMask((restore) => {
        const waiter = this.acquireOrWait(permits);
        if (waiter === Acquired) {
          return IO.addFinalizer(() => IO.succeed(() => this.release(permits)));
        }
        const leaveWhenScopeCloses = IO.addFinalizer(() =>
          IO.fiberIdWith((closerId) => {
            this.leave(waiter);
            this.interruptWait(waiter, closerId);
            return IO.unit;
          }),
        );
        return leaveWhenScopeCloses.zipRight(
          restore(this.await(waiter)).matchCauseIO(
            (cause) => {
              this.leave(waiter);
              waiter.state = IO.unit;
              return IO.failCauseNow(cause);
            },
            () => {
              const state  = waiter.state;
              waiter.state = IO.unit;
              return state !== null && state !== Granted && typeof state !== "function" ? state : IO.unit;
            },
          ),
        );
      });
    } else if (permits === 0) {
      return IO.unit;
    } else {
      return IO.halt(negativePermits(permits, "Semaphore.withPermitsScoped"));
    }
  }

  /**
   * Attempts to immediately take `n` permits without queuing. Returns `false` if
   * any fiber is waiting or fewer than `n` permits are free.
   */
  private tryAcquire(n: number): boolean {
    if (this.head !== null || this.free < n) {
      return false;
    }
    this.free -= n;
    return true;
  }

  /**
   * Acquires `n` permits immediately (returning `Acquired`) if no fiber waits and
   * enough permits are free; otherwise enqueues a `Waiter`, transferring any free
   * permits as partial ownership if this waiter becomes the head.
   */
  private acquireOrWait(n: number): Waiter {
    if (this.head !== null) {
      return this.append(n, n);
    }
    if (this.free >= n) {
      this.free -= n;
      return Acquired;
    }
    const taken = this.free;
    this.free   = 0;
    return this.append(n, n - taken);
  }

  /**
   * Appends a new waiter to the tail of the FIFO queue and increments `waiters`.
   */
  private append(requested: number, missing: number): Waiter {
    const waiter = new Waiter(requested, missing);
    if (this.tail === null) {
      this.head = waiter;
    } else {
      this.tail.next = waiter;
      waiter.prev    = this.tail;
    }
    this.tail     = waiter;
    this.waiters += 1;
    return waiter;
  }

  /**
   * Unlinks `waiter` from the doubly-linked queue in O(1) time, clears its links,
   * marks it as unqueued, and decrements `waiters`.
   */
  private unlink(waiter: Waiter): void {
    if (waiter.prev === null) {
      this.head = waiter.next;
    } else {
      waiter.prev.next = waiter.next;
    }
    if (waiter.next === null) {
      this.tail = waiter.prev;
    } else {
      waiter.next.prev = waiter.prev;
    }
    waiter.prev   = null;
    waiter.next   = null;
    waiter.queued = false;
    this.waiters -= 1;
  }

  /**
   * Returns `n` permits to the semaphore, adding them to `free` if no fiber waits
   * or distributing them from the head of the queue in FIFO order.
   */
  private release(n: number): void {
    if (this.head === null) {
      this.free += n;
    } else {
      this.wake(this.handOut(n));
    }
  }

  /**
   * Applies `n` permits strictly from `head` forward, unlinking each waiter whose
   * `missing` count reaches `0` and collecting them into a singly-linked list via
   * `next`. Any leftover permits after draining the queue are added to `free`.
   */
  private handOut(n: number): Waiter | null {
    let left                     = n;
    let woken: Waiter | null     = null;
    let lastWoken: Waiter | null = null;

    while (left > 0 && this.head !== null) {
      const waiter = this.head;
      if (waiter.missing <= left) {
        left          -= waiter.missing;
        waiter.missing = 0;
        this.unlink(waiter);
        if (lastWoken === null) {
          woken = waiter;
        } else {
          lastWoken.next = waiter;
        }
        lastWoken = waiter;
      } else {
        waiter.missing -= left;
        left            = 0;
      }
    }

    if (this.head === null) {
      this.free += left;
    }

    return woken;
  }

  /**
   * Grants each waiter in the singly-linked list returned by `handOut`, clearing
   * `next` links before invoking callbacks.
   */
  private wake(woken: Waiter | null): void {
    let current = woken;
    while (current !== null) {
      const next   = current.next;
      current.next = null;
      this.grant(current);
      current = next;
    }
  }

  /**
   * Idempotently removes `waiter` and returns any permits it held: partial permits
   * if it was still queued, or all `requested` permits if it had already been granted.
   */
  private leave(waiter: Waiter): void {
    if (waiter.hasLeft) {
      return;
    }
    waiter.hasLeft = true;
    if (waiter.queued) {
      this.unlink(waiter);
      this.wake(this.handOut(waiter.requested - waiter.missing));
    } else {
      this.release(waiter.requested);
    }
  }

  /**
   * Transitions `waiter` to `Granted` and invokes its callback with `IO.unit` if
   * suspended. Leaves existing `Granted` or `UIO<void>` interruption states intact.
   */
  private grant(waiter: Waiter): void {
    const state = waiter.state;
    if (state === null) {
      waiter.state = Granted;
    } else if (typeof state === "function") {
      waiter.state = Granted;
      state(IO.unit);
    }
  }

  /**
   * Transitions `waiter` to `IO.interruptAs(closerId)` and invokes its callback if
   * suspended. Overwrites `Granted` to cover the grant-to-resume window in
   * `withPermitsScoped`, but leaves an existing `UIO<void>` state untouched.
   */
  private interruptWait(waiter: Waiter, closerId: FiberId): void {
    const state = waiter.state;
    if (state !== null && state !== Granted && typeof state !== "function") {
      return;
    }
    const interruption = IO.interruptAs(closerId);
    waiter.state       = interruption;
    if (typeof state === "function") {
      state(interruption);
    }
  }

  /**
   * Suspends the current fiber on an `IOTag.Async` node until `waiter` is granted
   * or interrupted, returning synchronously if its state is already resolved.
   */
  private await(waiter: Waiter, __tsplusTrace?: string): UIO<void> {
    const io = new IOPrimitive(IOTag.Async) as any;
    io.i0    = (callback: WaiterCallback) => {
      const state = waiter.state;
      if (state === null) {
        waiter.state = callback;
        return null;
      }
      if (state === Granted) {
        return IO.concrete(IO.unit);
      }
      return IO.concrete(state as UIO<void>);
    };
    io.i1    = blockingOnNone;
    io.trace = __tsplusTrace;
    return io;
  }

  /**
   * Returns a failure handler that releases `n` permits and re-fails with the
   * original cause, reusing the cached closure when `n === 1`.
   */
  private releaseAfterFailure<E>(n: number): (cause: Cause<E>) => FIO<E, never> {
    if (n === 1) {
      return this.releaseOneAfterFailure as (cause: Cause<E>) => FIO<E, never>;
    }
    return (cause) => {
      this.release(n);
      return IO.failCauseNow(cause);
    };
  }

  /**
   * Returns a success handler that releases `n` permits and succeeds with the
   * original value, reusing the cached closure when `n === 1`.
   */
  private releaseAfterSuccess<A>(n: number): (a: A) => UIO<A> {
    if (n === 1) {
      return this.releaseOneAfterSuccess as (a: A) => UIO<A>;
    }
    return (a) => {
      this.release(n);
      return IO.succeedNow(a);
    };
  }

  /**
   * Runs `io` and ensures `n` permits are released on both success and failure.
   */
  private runThenRelease<R, E, A>(n: number, io: IO<R, E, A>, __tsplusTrace?: string): IO<R, E, A> {
    return io.matchCauseIO(this.releaseAfterFailure<E>(n), this.releaseAfterSuccess<A>(n));
  }
}
