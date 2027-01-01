import type { FiberRuntime } from "@fncts/io/Fiber/FiberRuntime";

import { IllegalArgumentError } from "@fncts/base/data/exceptions";
import { FiberStatusTag } from "@fncts/io/FiberStatus/definition";
import { Assertion, halts } from "@fncts/test/control/Assertion";
import { TestClock } from "@fncts/test/control/TestClock";

function hold(sem: Semaphore, n: number): UIO<{ readonly release: UIO<void> }> {
  return Do((Δ) => {
    const held    = Δ(Future.make<never, void>());
    const release = Δ(Future.make<never, void>());
    const fiber   = Δ(sem.withPermits(n)(held.succeed() > release.await).fork);
    Δ(held.await);
    return { release: release.succeed() > fiber.join };
  });
}

function suspended(fiber: Fiber.Runtime<any, any>): UIO<void> {
  return fiber.status.flatMap((status) =>
    status._tag === FiberStatusTag.Suspended ? IO.unit : IO.yieldNow > suspended(fiber),
  );
}

class InterruptOnSecondResume extends Supervisor<void> {
  readonly value           = IO.unit;
  private readonly resumes = new Map<FiberId, number>();

  unsafeOnStart(): void {
    return;
  }

  unsafeOnEnd(): void {
    return;
  }

  unsafeOnResume<E, A>(fiber: Fiber.Runtime<E, A>): void {
    const count = (this.resumes.get(fiber.id) ?? 0) + 1;
    this.resumes.set(fiber.id, count);
    if (count === 2) {
      (fiber as FiberRuntime<any, any>).tellInterrupt(Cause.interrupt(FiberId.none));
    }
  }
}

const isIllegalArgumentError = Assertion.make<unknown>(
  "isIllegalArgumentError",
  [],
  (e) => e instanceof IllegalArgumentError,
);

suite("Semaphore", () => {
  suite("basic operations", () => {
    test.io(
      "withPermit releases on interruption",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(1));
        const started = Δ(Future.make<never, void>());
        const fiber   = Δ(sem.withPermit(started.succeed() > IO.never).fork);
        Δ(started.await);
        const heldAvailable = Δ(sem.available());
        Δ(fiber.interrupt);
        const afterAvailable = Δ(sem.available());
        return heldAvailable.assert(strictEqualTo(0)) && afterAvailable.assert(strictEqualTo(1));
      }),
    );

    test.io(
      "withPermit releases on failure",
      Do((Δ) => {
        const sem  = Δ(Semaphore.make(1));
        const exit = Δ(sem.withPermit(IO.failNow("boom")).result);
        const av   = Δ(sem.available());
        return exit.assert(fails(strictEqualTo("boom"))) && av.assert(strictEqualTo(1));
      }),
    );

    test.io(
      "withPermit releases on defect",
      Do((Δ) => {
        const sem  = Δ(Semaphore.make(1));
        const exit = Δ(sem.withPermit(IO.halt("defect")).result);
        const av   = Δ(sem.available());
        return exit.assert(halts(strictEqualTo("defect"))) && av.assert(strictEqualTo(1));
      }),
    );

    test.io(
      "tryWithPermit returns Just when free and Nothing when held",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(1));
        const first  = Δ(sem.tryWithPermit(IO.succeedNow(42)));
        const holder = Δ(hold(sem, 1));
        const second = Δ(sem.tryWithPermit(IO.succeedNow(99)));
        Δ(holder.release);
        const third = Δ(sem.tryWithPermit(IO.succeedNow(7)));
        const av    = Δ(sem.available());
        return (
          first.assert(isJust(strictEqualTo(42))) &&
          second.assert(isNothing) &&
          third.assert(isJust(strictEqualTo(7))) &&
          av.assert(strictEqualTo(1))
        );
      }),
    );

    test.io(
      "withPermits acquires and releases multiple permits",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(5));
        const during = Δ(sem.withPermits(3)(sem.available()));
        const after  = Δ(sem.available());
        return during.assert(strictEqualTo(2)) && after.assert(strictEqualTo(5));
      }),
    );

    test.io(
      "tryWithPermits works with multiple permits and returns Nothing when held or while waiters exist",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(4));
        const ok      = Δ(sem.tryWithPermits(3)(sem.available()));
        const tooMany = Δ(sem.tryWithPermits(5)(IO.succeedNow(1)));
        const holder  = Δ(hold(sem, 2));
        const waiter  = Δ(sem.withPermits(3)(IO.unit).fork);
        Δ(suspended(waiter));
        const blocked = Δ(sem.tryWithPermits(1)(IO.succeedNow(1)));
        Δ(waiter.interrupt);
        Δ(holder.release);
        const av = Δ(sem.available());
        return (
          ok.assert(isJust(strictEqualTo(1))) &&
          tooMany.assert(isNothing) &&
          blocked.assert(isNothing) &&
          av.assert(strictEqualTo(4))
        );
      }),
    );

    test.io(
      "awaiting counts queued waiters and returns to 0",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(1));
        const initial = Δ(sem.awaiting());
        const holder  = Δ(hold(sem, 1));
        const waiter1 = Δ(sem.withPermit(IO.unit).fork);
        Δ(suspended(waiter1));
        const one     = Δ(sem.awaiting());
        const waiter2 = Δ(sem.withPermit(IO.unit).fork);
        Δ(suspended(waiter2));
        const two = Δ(sem.awaiting());
        Δ(holder.release);
        Δ(waiter1.join);
        Δ(waiter2.join);
        const final = Δ(sem.awaiting());
        const av    = Δ(sem.available());
        return (
          initial.assert(strictEqualTo(0)) &&
          one.assert(strictEqualTo(1)) &&
          two.assert(strictEqualTo(2)) &&
          final.assert(strictEqualTo(0)) &&
          av.assert(strictEqualTo(1))
        );
      }),
    );
  });

  suite("fairness", () => {
    test.io(
      "a waiter needing more permits than are free keeps later requests out",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(3));
        const holder  = Δ(hold(sem, 2));
        const waiter1 = Δ(sem.withPermits(2)(IO.unit).fork);
        Δ(suspended(waiter1));
        const ran2    = Δ(Ref.make(false));
        const waiter2 = Δ(sem.withPermit(ran2.set(true)).fork);
        Δ(suspended(waiter2));

        const av       = Δ(sem.available());
        const tryOne   = Δ(sem.tryWithPermit(IO.succeedNow(1)));
        const waiting  = Δ(sem.awaiting());
        const ran2Flag = Δ(ran2.get);

        Δ(holder.release);
        Δ(waiter1.join);
        Δ(waiter2.join);

        const afterAv      = Δ(sem.available());
        const afterWaiting = Δ(sem.awaiting());
        const ran2After    = Δ(ran2.get);

        return (
          av.assert(strictEqualTo(0)) &&
          tryOne.assert(isNothing) &&
          waiting.assert(strictEqualTo(2)) &&
          ran2Flag.assert(isFalse) &&
          afterAv.assert(strictEqualTo(3)) &&
          afterWaiting.assert(strictEqualTo(0)) &&
          ran2After.assert(isTrue)
        );
      }),
    );

    test.io(
      "a request for more permits than capacity blocks later requests until interrupted",
      Do((Δ) => {
        const sem = Δ(Semaphore.make(2));
        const big = Δ(sem.withPermits(3)(IO.unit).fork);
        Δ(suspended(big));
        const ran   = Δ(Ref.make(false));
        const small = Δ(sem.withPermit(ran.set(true)).fork);
        Δ(suspended(small));

        const avDuring  = Δ(sem.available());
        const ranDuring = Δ(ran.get);

        Δ(big.interrupt);
        Δ(small.join);

        const ranAfter = Δ(ran.get);
        const avAfter  = Δ(sem.available());

        return (
          avDuring.assert(strictEqualTo(0)) &&
          ranDuring.assert(isFalse) &&
          ranAfter.assert(isTrue) &&
          avAfter.assert(strictEqualTo(2))
        );
      }),
    );

    test.io(
      "emptying the waiter queue with leftover permits sets free to leftover, not initial capacity",
      Do((Δ) => {
        const sem      = Δ(Semaphore.make(2));
        const holder   = Δ(hold(sem, 2));
        const bHeld    = Δ(Future.make<never, void>());
        const bRelease = Δ(Future.make<never, void>());
        const fiberB   = Δ(sem.withPermits(1)(bHeld.succeed() > bRelease.await).fork);
        Δ(suspended(fiberB));

        Δ(holder.release);
        Δ(bHeld.await);

        const avWhileBHeld = Δ(sem.available());
        Δ(bRelease.succeed());
        Δ(fiberB.join);
        const avAfterB = Δ(sem.available());

        return avWhileBHeld.assert(strictEqualTo(1)) && avAfterB.assert(strictEqualTo(2));
      }),
    );
  });

  suite("interruption", () => {
    test.io(
      "interrupting a waiter returns partial permits",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(3));
        const holder = Δ(hold(sem, 2));
        const waiter = Δ(sem.withPermits(2)(IO.unit).fork);
        Δ(suspended(waiter));
        Δ(waiter.interrupt);
        const avAfterInterrupt = Δ(sem.available());
        Δ(holder.release);
        const avAfterRelease = Δ(sem.available());
        return avAfterInterrupt.assert(strictEqualTo(1)) && avAfterRelease.assert(strictEqualTo(3));
      }),
    );

    test.io(
      "interrupting the first waiter unblocks the second",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(2));
        const holder  = Δ(hold(sem, 1));
        const waiter1 = Δ(sem.withPermits(2)(IO.unit).fork);
        Δ(suspended(waiter1));
        const done2   = Δ(Future.make<never, void>());
        const waiter2 = Δ(sem.withPermit(done2.succeed()).fork);
        Δ(suspended(waiter2));

        Δ(waiter1.interrupt);
        Δ(done2.await);
        Δ(waiter2.join);
        Δ(holder.release);

        const av = Δ(sem.available());
        const aw = Δ(sem.awaiting());
        return av.assert(strictEqualTo(2)) && aw.assert(strictEqualTo(0));
      }),
    );

    test.io(
      "interrupting the second waiter does not grant permits to the first",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(2));
        const holder  = Δ(hold(sem, 1));
        const ran1    = Δ(Ref.make(false));
        const waiter1 = Δ(sem.withPermits(2)(ran1.set(true)).fork);
        Δ(suspended(waiter1));
        const waiter2 = Δ(sem.withPermit(IO.unit).fork);
        Δ(suspended(waiter2));

        Δ(waiter2.interrupt);
        const ran1Before = Δ(ran1.get);
        const avBefore   = Δ(sem.available());
        const awBefore   = Δ(sem.awaiting());

        Δ(holder.release);
        Δ(waiter1.join);

        const ran1After = Δ(ran1.get);
        const avAfter   = Δ(sem.available());
        return (
          ran1Before.assert(isFalse) &&
          avBefore.assert(strictEqualTo(0)) &&
          awBefore.assert(strictEqualTo(1)) &&
          ran1After.assert(isTrue) &&
          avAfter.assert(strictEqualTo(2))
        );
      }),
    );

    test.io(
      "interrupting a waiter right as it resumes returns permits without running the body",
      Do((Δ) => {
        const sem        = Δ(Semaphore.make(1));
        const holder     = Δ(hold(sem, 1));
        const ran        = Δ(Ref.make(false));
        const supervisor = new InterruptOnSecondResume();
        const waiter     = Δ(sem.withPermit(ran.set(true)).fork.supervised(supervisor));
        Δ(suspended(waiter));
        Δ(holder.release);
        const exit    = Δ(waiter.await);
        const ranFlag = Δ(ran.get);
        const av      = Δ(sem.available());
        const aw      = Δ(sem.awaiting());
        return (
          exit.assert(isInterrupted) &&
          ranFlag.assert(isFalse) &&
          av.assert(strictEqualTo(1)) &&
          aw.assert(strictEqualTo(0))
        );
      }),
    );

    test.io(
      "waiters failing, halting, or interrupted after waiting release permits once",
      Do((Δ) => {
        const sem = Δ(Semaphore.make(1));

        const holder1 = Δ(hold(sem, 1));
        const failing = Δ(sem.withPermit(IO.failNow("err")).fork);
        Δ(suspended(failing));
        Δ(holder1.release);
        const failExit = Δ(failing.await);
        const av1      = Δ(sem.available());

        const holder2 = Δ(hold(sem, 1));
        const halting = Δ(sem.withPermit(IO.halt("die")).fork);
        Δ(suspended(halting));
        Δ(holder2.release);
        const haltExit = Δ(halting.await);
        const av2      = Δ(sem.available());

        const holder3     = Δ(hold(sem, 1));
        const bodyStarted = Δ(Future.make<never, void>());
        const interrupted = Δ(sem.withPermit(bodyStarted.succeed() > IO.never).fork);
        Δ(suspended(interrupted));
        Δ(holder3.release);
        Δ(bodyStarted.await);
        Δ(interrupted.interrupt);
        const av3 = Δ(sem.available());

        return (
          failExit.assert(fails(strictEqualTo("err"))) &&
          av1.assert(strictEqualTo(1)) &&
          haltExit.assert(halts(strictEqualTo("die"))) &&
          av2.assert(strictEqualTo(1)) &&
          av3.assert(strictEqualTo(1))
        );
      }),
    );

    test.io(
      "random concurrent interruptions lose no permits and leave awaiting === 0",
      Do((Δ) => {
        const capacity = 4;
        const sem      = Δ(Semaphore.make(capacity));
        const tasks    = Conc.range(1, 40).map((i) => {
          const permits = (i % capacity) + 1;
          return Do((Δ) => {
            const fiber  = Δ(sem.withPermits(permits)(IO.yieldNow > IO.yieldNow).fork);
            const action = i % 2 === 0 ? IO.yieldNow > fiber.interrupt : fiber.join.ignore;
            Δ(action);
          });
        });
        Δ(IO.foreachConcurrentDiscard(tasks, (t) => t));
        const av = Δ(sem.available());
        const aw = Δ(sem.awaiting());
        return av.assert(strictEqualTo(capacity)) && aw.assert(strictEqualTo(0));
      }),
    );
  });

  suite("concurrency invariants", () => {
    test.io(
      "repeated contention wakes all waiters without deadlock",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(1));
        const counter = Δ(Ref.make(0));
        const tasks   = Conc.range(1, 50).map(() => sem.withPermit(counter.update((n) => n + 1)));
        Δ(IO.foreachConcurrentDiscard(tasks, (t) => t));
        const total = Δ(counter.get);
        const av    = Δ(sem.available());
        const aw    = Δ(sem.awaiting());
        return total.assert(strictEqualTo(50)) && av.assert(strictEqualTo(1)) && aw.assert(strictEqualTo(0));
      }),
    );

    test.io(
      "permits held simultaneously never exceed capacity",
      Do((Δ) => {
        const capacity = 5;
        const sem      = Δ(Semaphore.make(capacity));
        const current  = Δ(Ref.make(0));
        const maxSeen  = Δ(Ref.make(0));

        const tasks = Conc.range(1, 60).map((i) => {
          const n = (i % capacity) + 1;
          return sem.withPermits(n)(
            Do((Δ) => {
              const now = Δ(current.updateAndGet((c) => c + n));
              Δ(maxSeen.update((m) => Math.max(m, now)));
              Δ(IO.yieldNow);
              Δ(current.update((c) => c - n));
            }),
          );
        });

        Δ(IO.foreachConcurrentDiscard(tasks, (t) => t));
        const peak = Δ(maxSeen.get);
        const av   = Δ(sem.available());
        const aw   = Δ(sem.awaiting());
        return (
          peak.assert(isLessThanOrEqualTo(capacity)) &&
          av.assert(strictEqualTo(capacity)) &&
          aw.assert(strictEqualTo(0))
        );
      }),
    );
  });

  suite("edge cases", () => {
    test.io(
      "negative initial permits preserve negative available count and make positive requests wait",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(-1));
        const av1    = Δ(sem.available());
        const waiter = Δ(sem.withPermit(IO.unit).fork);
        Δ(suspended(waiter));
        const avDuring = Δ(sem.available());
        const awDuring = Δ(sem.awaiting());
        Δ(waiter.interrupt);
        const avAfter = Δ(sem.available());
        const awAfter = Δ(sem.awaiting());
        return (
          av1.assert(strictEqualTo(-1)) &&
          avDuring.assert(strictEqualTo(0)) &&
          awDuring.assert(strictEqualTo(1)) &&
          avAfter.assert(strictEqualTo(-1)) &&
          awAfter.assert(strictEqualTo(0))
        );
      }),
    );

    test.io(
      "handles Number.MAX_SAFE_INTEGER permits",
      Do((Δ) => {
        const max    = Number.MAX_SAFE_INTEGER;
        const sem    = Δ(Semaphore.make(max));
        const holder = Δ(hold(sem, max));
        const avHeld = Δ(sem.available());
        const waiter = Δ(sem.withPermits(max)(sem.available()).fork);
        Δ(suspended(waiter));
        Δ(holder.release);
        const avInside = Δ(waiter.join);
        const avAfter  = Δ(sem.available());
        return (
          avHeld.assert(strictEqualTo(0)) && avInside.assert(strictEqualTo(0)) && avAfter.assert(strictEqualTo(max))
        );
      }),
    );

    test.io(
      "zero-permit operations run immediately even when no permits are free",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(1));
        const holder = Δ(hold(sem, 1));
        const r1     = Δ(sem.withPermits(0)(IO.succeedNow("ok")));
        const r2     = Δ(sem.tryWithPermits(0)(IO.succeedNow("ok")));
        const scope  = Δ(Scope.make);
        const r3     = Δ(scope.extend(sem.withPermitsScoped(0)));
        Δ(scope.close(Exit.unit));
        Δ(holder.release);
        const av = Δ(sem.available());
        return (
          r1.assert(strictEqualTo("ok")) &&
          r2.assert(isJust(strictEqualTo("ok"))) &&
          r3.assert(isUnit) &&
          av.assert(strictEqualTo(1))
        );
      }),
    );

    test.io(
      "negative permit requests halt with IllegalArgumentError without changing available()",
      Do((Δ) => {
        const sem   = Δ(Semaphore.make(2));
        const exit1 = Δ(sem.withPermits(-1)(IO.unit).result);
        const exit2 = Δ(sem.tryWithPermits(-2)(IO.unit).result);
        const scope = Δ(Scope.make);
        const exit3 = Δ(scope.extend(sem.withPermitsScoped(-3)).result);
        Δ(scope.close(Exit.unit));
        const av = Δ(sem.available());
        return (
          exit1.assert(halts(isIllegalArgumentError)) &&
          exit2.assert(halts(isIllegalArgumentError)) &&
          exit3.assert(halts(isIllegalArgumentError)) &&
          av.assert(strictEqualTo(2))
        );
      }),
    );
  });

  suite("scoped", () => {
    test.io(
      "withPermitsScoped waits, can be interrupted, and releases on scope close",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(2));
        const holder = Δ(hold(sem, 2));

        const scope1  = Δ(Scope.make);
        const waiter1 = Δ(scope1.extend(sem.withPermitsScoped(2)).fork);
        Δ(suspended(waiter1));
        Δ(waiter1.interrupt);
        Δ(scope1.close(Exit.unit));

        const scope2  = Δ(Scope.make);
        const got     = Δ(Future.make<never, void>());
        const waiter2 = Δ((scope2.extend(sem.withPermitsScoped(2)) > got.succeed()).fork);
        Δ(suspended(waiter2));
        Δ(holder.release);
        Δ(got.await);
        Δ(waiter2.join);
        const avWhileHeld = Δ(sem.available());
        Δ(scope2.close(Exit.unit));
        const avAfterClose = Δ(sem.available());

        return avWhileHeld.assert(strictEqualTo(0)) && avAfterClose.assert(strictEqualTo(2));
      }),
    );

    test.io(
      "stopping wait in withPermitsScoped while scope stays open unblocks waiters behind it",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(2));
        const holder  = Δ(hold(sem, 1));
        const scope1  = Δ(Scope.make);
        const waiter1 = Δ(scope1.extend(sem.withPermitsScoped(2)).fork);
        Δ(suspended(waiter1));
        const done2   = Δ(Future.make<never, void>());
        const waiter2 = Δ(sem.withPermit(done2.succeed()).fork);
        Δ(suspended(waiter2));

        Δ(waiter1.interrupt);
        Δ(done2.await);
        Δ(waiter2.join);
        Δ(holder.release);
        Δ(scope1.close(Exit.unit));

        const av = Δ(sem.available());
        const aw = Δ(sem.awaiting());
        return av.assert(strictEqualTo(2)) && aw.assert(strictEqualTo(0));
      }),
    );

    test.io(
      "interrupting withPermitsScoped right as it gets permits returns them once",
      Do((Δ) => {
        const sem        = Δ(Semaphore.make(1));
        const holder     = Δ(hold(sem, 1));
        const scope      = Δ(Scope.make);
        const supervisor = new InterruptOnSecondResume();
        const waiter     = Δ(scope.extend(sem.withPermitScoped()).fork.supervised(supervisor));
        Δ(suspended(waiter));
        Δ(holder.release);
        const exit = Δ(waiter.await);
        Δ(scope.close(Exit.unit));
        const av = Δ(sem.available());
        const aw = Δ(sem.awaiting());
        return exit.assert(isInterrupted) && av.assert(strictEqualTo(1)) && aw.assert(strictEqualTo(0));
      }),
    );

    test.io(
      "timeout in withPermitsScoped while scope stays open leaves awaiting === 0",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(1));
        const holder = Δ(hold(sem, 1));
        const scope  = Δ(Scope.make);
        const waiter = Δ(scope.extend(sem.withPermitScoped().timeout((1).milliseconds)).fork);
        Δ(suspended(waiter));
        Δ(TestClock.adjust(1));
        const result = Δ(waiter.join);
        const aw     = Δ(sem.awaiting());
        Δ(holder.release);
        Δ(scope.close(Exit.unit));
        const av = Δ(sem.available());
        return result.assert(isNothing) && aw.assert(strictEqualTo(0)) && av.assert(strictEqualTo(1));
      }),
    );

    test.io(
      "closing a scope while a fiber waits interrupts only that fiber (even inside uninterruptible)",
      Do((Δ) => {
        const sem     = Δ(Semaphore.make(1));
        const holder  = Δ(hold(sem, 1));
        const scope1  = Δ(Scope.make);
        const scope2  = Δ(Scope.make);
        const waiter1 = Δ(scope1.extend(sem.withPermitScoped()).uninterruptible.fork);
        Δ(suspended(waiter1));
        const done2   = Δ(Future.make<never, void>());
        const waiter2 = Δ((scope2.extend(sem.withPermitScoped()) > done2.succeed()).fork);
        Δ(suspended(waiter2));

        Δ(scope1.close(Exit.unit));
        const exit1 = Δ(waiter1.await);

        Δ(holder.release);
        Δ(done2.await);
        Δ(waiter2.join);
        Δ(scope2.close(Exit.unit));

        const av = Δ(sem.available());
        const aw = Δ(sem.awaiting());
        return exit1.assert(isInterrupted) && av.assert(strictEqualTo(1)) && aw.assert(strictEqualTo(0));
      }),
    );

    test.io(
      "closing a scope as a fiber begins waiting never leaves it waiting",
      Do((Δ) => {
        const sem    = Δ(Semaphore.make(1));
        const holder = Δ(hold(sem, 1));
        const scope  = Δ(Scope.make);
        Δ(scope.close(Exit.unit));
        const exit = Δ(scope.extend(sem.withPermitScoped()).result);
        const aw   = Δ(sem.awaiting());
        Δ(holder.release);
        const av = Δ(sem.available());
        return exit.assert(isInterrupted) && aw.assert(strictEqualTo(0)) && av.assert(strictEqualTo(1));
      }),
    );

    test.io(
      "closing holder scope and waiter scope back-to-back fails waiter with interruption as closer",
      Do((Δ) => {
        const sem         = Δ(Semaphore.make(1));
        const holderScope = Δ(Scope.make);
        Δ(holderScope.extend(sem.withPermitScoped()));
        const waiterScope = Δ(Scope.make);
        const waiter      = Δ(waiterScope.extend(sem.withPermitScoped()).fork);
        Δ(suspended(waiter));

        const closerId = Δ(IO.fiberId);
        Δ(holderScope.close(Exit.unit) > waiterScope.close(Exit.unit));

        const exit                = Δ(waiter.await);
        const av                  = Δ(sem.available());
        const aw                  = Δ(sem.awaiting());
        const interruptedByCloser = exit.match(
          (cause) => cause.interruptors.has(closerId),
          () => false,
        );

        return (
          exit.assert(isOnlyInterrupted) &&
          interruptedByCloser.assert(isTrue) &&
          av.assert(strictEqualTo(1)) &&
          aw.assert(strictEqualTo(0))
        );
      }),
    );

    test.io(
      "concurrent scope close with permit release to neighboring waiters loses no permits or fibers",
      Do((Δ) => {
        const sem   = Δ(Semaphore.make(2));
        const tasks = Conc.range(1, 30).map((i) =>
          Do((Δ) => {
            const scope  = Δ(Scope.make);
            const fiber  = Δ(scope.extend(sem.withPermitsScoped((i % 2) + 1)).fork);
            const action =
              i % 3 === 0 ? IO.yieldNow > scope.close(Exit.unit) > fiber.await : fiber.await > scope.close(Exit.unit);
            Δ(action);
          }),
        );
        Δ(IO.foreachConcurrentDiscard(tasks, (t) => t));
        const av = Δ(sem.available());
        const aw = Δ(sem.awaiting());
        return av.assert(strictEqualTo(2)) && aw.assert(strictEqualTo(0));
      }),
    );
  });
});
