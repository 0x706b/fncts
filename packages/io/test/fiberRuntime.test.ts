import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";

import { ExitTag } from "@fncts/base/data/Exit";
import { FiberRuntime } from "@fncts/io/Fiber/FiberRuntime";
import { FiberRefs } from "@fncts/io/FiberRefs";
import { type FiberStatus, FiberStatusTag } from "@fncts/io/FiberStatus/definition";
import { IsFatal } from "@fncts/io/internal/IsFatal";
import { AsyncScheduler, StagedScheduler } from "@fncts/io/internal/Scheduler";
import { IOPrimitive, IOTag } from "@fncts/io/IO/definition";
import { Runtime } from "@fncts/io/IO/runtime";
import { RuntimeFlag } from "@fncts/io/RuntimeFlag";
import { RuntimeFlags } from "@fncts/io/RuntimeFlags";
import { Supervisor } from "@fncts/io/Supervisor/definition";
import { deepEqualTo } from "@fncts/test/control/Assertion";
import { runTest, suite, test } from "@fncts/test/vitest";

class CountingSupervisor extends Supervisor<void> {
  readonly value = IO.unit;
  onStartCount   = 0;
  onEndCount     = 0;
  onEndExits: Array<Exit<any, any>>           = [];
  onEndFibers: Array<Fiber.Runtime<any, any>> = [];

  unsafeOnStart() {
    this.onStartCount += 1;
  }

  unsafeOnEnd<E, A>(value: Exit<E, A>, fiber: Fiber.Runtime<E, A>) {
    this.onEndCount += 1;
    this.onEndExits.push(value);
    this.onEndFibers.push(fiber);
  }
}

class ThrowingOpSupervisor extends CountingSupervisor {
  unsafeOnEffect() {
    throw new Error("boom in unsafeOnEffect");
  }
}

function makeWhileLoop(
  check: () => boolean,
  body: () => IO<any, any, any>,
  process: (value: any) => void,
): IO<never, never, void> {
  const io = new IOPrimitive(IOTag.WhileLoop) as any;
  io.i0    = check;
  io.i1    = body;
  io.i2    = process;
  return io;
}

function makeRawFiber<E = never, A = void>(
  runtimeFlags: RuntimeFlags = RuntimeFlags.default,
  fiberRefs: FiberRefs = FiberRefs(HashMap()),
): FiberRuntime<E, A> {
  return new FiberRuntime<E, A>(FiberId.unsafeMake("test"), fiberRefs, runtimeFlags);
}

suite("FiberRuntime", () => {
  suite("flat iterative runLoop and WhileLoop", () => {
    test.io(
      "WhileLoop with IO.async body runs all iterations",
      Do((Δ) => {
        let count   = 0;
        const items = [] as Array<number>;

        const loop = makeWhileLoop(
          () => count < 5,
          () =>
            IO.async<never, never, number>((cb) => {
              const n = count;
              queueMicrotask(() => cb(IO.succeedNow(n)));
            }),
          (v: number) => {
            items.push(v);
            count += 1;
          },
        );

        Δ(loop);
        return items.assert(deepEqualTo([0, 1, 2, 3, 4]));
      }),
    );

    test.io(
      "WhileLoop with IO.yieldNow body runs all iterations",
      Do((Δ) => {
        let count   = 0;
        const items = [] as Array<number>;

        const loop = makeWhileLoop(
          () => count < 5,
          () => IO.yieldNow.as(count),
          (v: number) => {
            items.push(v);
            count += 1;
          },
        );

        Δ(loop);
        return items.assert(deepEqualTo([0, 1, 2, 3, 4]));
      }),
    );

    test.io(
      "WhileLoop with false initial check skips body and process",
      Do((Δ) => {
        let bodyCalls    = 0;
        let processCalls = 0;

        const loop = makeWhileLoop(
          () => false,
          () =>
            IO.succeed(() => {
              bodyCalls += 1;
              return 1;
            }),
          () => {
            processCalls += 1;
          },
        );

        const res = Δ(loop);
        return (
          res.assert(strictEqualTo(undefined)) &&
          bodyCalls.assert(strictEqualTo(0)) &&
          processCalls.assert(strictEqualTo(0))
        );
      }),
    );

    test.each(["process", "check"])("final WhileLoop %s honors interruption before outer success", (interruptIn) => {
      const fiber   = makeRawFiber();
      let count     = 0;
      let continued = false;
      const loop    = makeWhileLoop(
        () => {
          if (count === 1 && interruptIn === "check") {
            fiber.tellInterrupt(Cause.interrupt(fiber.id));
          }
          return count < 1;
        },
        () => IO.unit,
        () => {
          count += 1;
          if (interruptIn === "process") {
            fiber.tellInterrupt(Cause.interrupt(fiber.id));
          }
        },
      );

      const exit = fiber.start(
        loop >
          IO.succeed(() => {
            continued = true;
          }),
      );

      return (
        (exit !== null && exit._tag === ExitTag.Failure && exit.cause.isInterrupted).assert(isTrue) &&
        continued.assert(isFalse)
      );
    });

    test.io(
      "WhileLoop unwinds on failure",
      Do((Δ) => {
        let count  = 0;
        const loop = makeWhileLoop(
          () => count < 5,
          () => {
            if (count === 2) {
              return IO.fail("boom");
            }
            return IO.yieldNow.as(count);
          },
          () => {
            count += 1;
          },
        );

        const exit = Δ(loop.result);
        return exit.assert(fails(strictEqualTo("boom"))) && count.assert(strictEqualTo(2));
      }),
    );

    test.io(
      "parent exit awaits all live async children",
      Do((Δ) => {
        const finalized = Δ(Ref.make<Array<number>>([]));

        const makeChild = (id: number) =>
          IO.never.ensuring(
            IO.async<never, never, void>((cb) => {
              setTimeout(() => cb(IO.unit), id * 5);
            }).flatMap(() => finalized.update((arr) => [...arr, id])),
          );

        const parent = Δ(
          Do((Δ) => {
            Δ(makeChild(1).fork);
            Δ(makeChild(2).fork);
            Δ(makeChild(3).fork);
            Δ(IO.yieldNow);
          }).fork,
        );

        Δ(parent.join);
        const done = Δ(finalized.get);
        return done.sort((a, b) => a - b).assert(deepEqualTo([1, 2, 3]));
      }),
    );

    test.io(
      "deep flatMap chain (2,500+ frames) completes without stack overflow",
      Do((Δ) => {
        let io: IO<never, never, number> = IO.succeedNow(0);
        for (let i = 0; i < 2500; i++) {
          io = io.flatMap((n) => IO.succeedNow(n + 1));
        }
        const result = Δ(io);
        return result.assert(strictEqualTo(2500));
      }),
    );
  });

  suite("liveness, addChild, and addChildren", () => {
    test("isAlive and isDone reflect _exitValue", () => {
      const fiber = makeRawFiber<never, number>();
      const alive = fiber.isAlive().assert(isTrue) && fiber.isDone().assert(isFalse);

      fiber.start(IO.succeedNow(42));
      const exit = fiber.exitValue();
      return (
        alive &&
        fiber.isAlive().assert(isFalse) &&
        fiber.isDone().assert(isTrue) &&
        (exit !== null && exit._tag === ExitTag.Success && exit.value === 42).assert(isTrue)
      );
    });

    test("addChild ignores dead child", () => {
      const parent = makeRawFiber<any, any>();
      const dead   = makeRawFiber<any, any>();
      dead.start(IO.succeedNow(1));

      parent.addChild(dead);
      return parent.getChildren().has(dead).assert(isFalse);
    });

    test("addChild adds live child to live parent and interrupts immediately if parent interrupted", () => {
      const parent = makeRawFiber<any, any>();
      const child1 = makeRawFiber<any, any>();
      const child2 = makeRawFiber<any, any>();

      parent.addChild(child1);
      const added = parent.getChildren().has(child1).assert(isTrue) && child1.isInterrupted().assert(isFalse);

      parent.tellInterrupt(Cause.interrupt(FiberId.none));
      const interrupted = child1.isInterrupted().assert(isTrue);

      parent.addChild(child2);
      return (
        added && interrupted && parent.getChildren().has(child2).assert(isTrue) && child2.isInterrupted().assert(isTrue)
      );
    });

    test("addChild interrupts live child without retaining when parent is already dead", () => {
      const parent = makeRawFiber<any, any>();
      parent.start(IO.succeedNow(1));

      const child = makeRawFiber<any, any>();
      parent.addChild(child);

      return parent.getChildren().has(child).assert(isFalse) && child.isInterrupted().assert(isTrue);
    });

    test("addChildren handles live, interrupted, and dead parents consistently", () => {
      const deadParent = makeRawFiber<any, any>();
      deadParent.start(IO.succeedNow(1));

      const deadChild = makeRawFiber<any, any>();
      deadChild.start(IO.succeedNow(2));

      const liveChild1 = makeRawFiber<any, any>();
      const liveChild2 = makeRawFiber<any, any>();

      deadParent.addChildren([deadChild, liveChild1, liveChild2]);
      const deadParentResult =
        deadParent.getChildren().size.assert(strictEqualTo(0)) &&
        liveChild1.isInterrupted().assert(isTrue) &&
        liveChild2.isInterrupted().assert(isTrue);

      const liveParent = makeRawFiber<any, any>();
      const c1         = makeRawFiber<any, any>();
      const c2         = makeRawFiber<any, any>();
      liveParent.addChildren([deadChild, c1, c2]);
      return (
        deadParentResult &&
        liveParent.getChildren().has(deadChild).assert(isFalse) &&
        liveParent.getChildren().has(c1).assert(isTrue) &&
        liveParent.getChildren().has(c2).assert(isTrue)
      );
    });
  });

  suite("interruption safety", () => {
    test("interrupting 10,000 nested children does not overflow the call stack", () => {
      const fibers = Array.from({ length: 10001 }, () => makeRawFiber<any, any>());
      for (let i = 1; i < fibers.length; i++) {
        fibers[i - 1]!.addChild(fibers[i]!);
      }

      fibers[0]!.tellInterrupt(Cause.interrupt(FiberId.none));
      return fibers.every((fiber) => fiber.isInterrupted()).assert(isTrue);
    });

    test.each([false, true])("Sync effects honor self-interruption before succeeding (fused=%s)", (fused) => {
      const fiber   = makeRawFiber<never, number>();
      let continued = false;
      const sync    = IO.succeed(() => {
        fiber.tellInterrupt(Cause.interrupt(fiber.id));
        return 42;
      });
      const effect = fused
        ? sync.flatMap((value) => {
            continued = true;
            return IO.succeedNow(value);
          })
        : sync;

      const exit = fiber.start(effect);
      return (exit !== null && exit._tag === ExitTag.Failure).assert(isTrue) && continued.assert(isFalse);
    });
  });

  suite("RuntimeFlags.Patch and ignoreFlagsUpdate", () => {
    test("diff, exclude, and patch preserve all other flags accurately", () => {
      const flagsA = RuntimeFlags(
        RuntimeFlag.Interruption,
        RuntimeFlag.FiberRoots,
        RuntimeFlag.CooperativeYielding,
        RuntimeFlag.OpSupervision,
      );
      const flagsB = RuntimeFlags(RuntimeFlag.WindDown, RuntimeFlag.OpLog);

      const p = flagsA.diff(flagsB).exclude(RuntimeFlag.WindDown).exclude(RuntimeFlag.Interruption);

      const patched = p.patch(flagsA);

      return (
        patched.isEnabled(RuntimeFlag.FiberRoots).assert(isFalse) &&
        patched.isEnabled(RuntimeFlag.CooperativeYielding).assert(isFalse) &&
        patched.isEnabled(RuntimeFlag.OpSupervision).assert(isFalse) &&
        patched.isEnabled(RuntimeFlag.OpLog).assert(isTrue) &&
        patched.isEnabled(RuntimeFlag.WindDown).assert(isFalse) &&
        patched.isEnabled(RuntimeFlag.Interruption).assert(isTrue)
      );
    });

    test.io(
      "Fiber.inheritAll preserves flags excluding WindDown and Interruption",
      Do((Δ) => {
        const childFlags = RuntimeFlags(RuntimeFlag.Interruption, RuntimeFlag.OpLog);
        const child      = makeRawFiber<never, void>(childFlags);
        child.start(IO.unit);
        Δ(child.await);

        const before = Δ(IO.withFiberRuntime<never, never, RuntimeFlags>((_, st) => IO.succeedNow(st.runtimeFlags)));
        Δ(child.inheritAll);
        const after = Δ(IO.withFiberRuntime<never, never, RuntimeFlags>((_, st) => IO.succeedNow(st.runtimeFlags)));

        return (
          before.isEnabled(RuntimeFlag.Interruption).assert(isTrue) &&
          after.isEnabled(RuntimeFlag.Interruption).assert(isTrue) &&
          after.isEnabled(RuntimeFlag.WindDown).assert(isFalse) &&
          after.isEnabled(RuntimeFlag.OpLog).assert(isTrue)
        );
      }),
    );

    test.io(
      "adjacent uninterruptible regions do not leak interruption at boundary",
      Do((Δ) => {
        const entered  = Δ(Future.make<never, void>());
        const release  = Δ(Future.make<never, void>());
        const observed = Δ(Ref.make(false));

        const fiber = Δ(
          IO.uninterruptibleMask(
            (restore) =>
              restore(IO.uninterruptible(entered.succeed(undefined) > release.await > IO.unit)) > observed.set(true),
          ).fork,
        );

        Δ(entered.await);
        const interrupter = Δ(fiber.interrupt.fork);
        Δ(IO.yieldNow);
        Δ(release.succeed(undefined));
        const exit = Δ(interrupter.join);
        const ran  = Δ(observed.get);

        return exit.assert(isInterrupted) && ran.assert(isTrue);
      }),
    );
  });

  suite("async status and supervisor lifecycle", () => {
    test("synchronous IO.async callback resumes inline, clears async state, and scheduled fiber reports Running", () => {
      const fiber   = makeRawFiber<never, number>();
      let asyncCont = null as unknown;
      let blocking  = null as unknown;
      const exit    = fiber.start(
        IO.async<never, never, void>((cb) => cb(IO.unit)) >
          IO.withFiberRuntime<never, never, number>((f) => {
            asyncCont = (f as any)._asyncContWith;
            blocking  = (f as any)._blockingOn;
            return IO.succeedNow(42);
          }),
      );
      const resumed =
        (exit !== null && exit._tag === ExitTag.Success && exit.value === 42).assert(isTrue) &&
        (asyncCont === null).assert(isTrue) &&
        (blocking === null).assert(isTrue);

      // Freshly scheduled fiber (_scheduled = true, running = false) must report Running (R5.3)
      const scheduledFiber = makeRawFiber<never, number>();
      scheduledFiber.startFork(IO.succeedNow(1));
      const status = (scheduledFiber as any).getStatus() as FiberStatus;
      return resumed && status._tag.assert(strictEqualTo(FiberStatusTag.Running));
    });

    test("supervisor unsafeOnEnd is called exactly once for root and forked fibers", async () => {
      const initId     = FiberId.unsafeMake("init");
      const supervisor = new CountingSupervisor();
      const refs       = FiberRefs(HashMap()).updateAs(initId, FiberRef.currentSupervisor, supervisor);
      const runtime    = new Runtime(Environment.empty, RuntimeFlags.default, refs);

      const result = await runtime.unsafeRunPromise(
        Do((Δ) => {
          const child = Δ(IO.succeed(21).fork);
          const value = Δ(child.join);
          return value + 21;
        }),
      );

      return runTest(
        result.assert(strictEqualTo(42)) &&
          supervisor.onEndCount.assert(strictEqualTo(2)) &&
          supervisor.onStartCount.assert(strictEqualTo(2)),
      );
    });

    test.each([false, true])(
      "root and child retain startup supervision after changing supervisors (yields=%s)",
      async (yields) => {
        const startup          = new CountingSupervisor();
        const replacement      = new CountingSupervisor();
        const refs             = FiberRefs(HashMap()).updateAs(FiberId.unsafeMake("init"), FiberRef.currentSupervisor, startup);
        const runtime          = new Runtime(Environment.empty, RuntimeFlags.default, refs);
        const changeSupervisor = IO.withFiberRuntime((fiber) => {
          fiber.setFiberRef(FiberRef.currentSupervisor, replacement);
          return yields ? IO.yieldNow : IO.unit;
        });

        await runtime.unsafeRunPromise(
          Do((Δ) => {
            const child = Δ(changeSupervisor.fork);
            Δ(changeSupervisor);
            Δ(child.await);
          }),
        );

        return runTest(
          startup.onStartCount.assert(strictEqualTo(2)) &&
            startup.onEndCount.assert(strictEqualTo(2)) &&
            replacement.onStartCount.assert(strictEqualTo(0)) &&
            replacement.onEndCount.assert(strictEqualTo(0)),
        );
      },
    );

    test("joining a child applies its supervisor additions and removals", async () => {
      const startup     = new CountingSupervisor();
      const replacement = new CountingSupervisor();
      const refs        = FiberRefs(HashMap()).updateAs(FiberId.unsafeMake("init"), FiberRef.currentSupervisor, startup);
      const runtime     = new Runtime(Environment.empty, RuntimeFlags.default, refs);

      const inherited = await runtime.unsafeRunPromise(
        Do((Δ) => {
          const child = Δ(FiberRef.currentSupervisor.set(replacement).fork);
          Δ(child.join);
          const supervisor = Δ(FiberRef.currentSupervisor.get);
          return supervisor.toSet;
        }),
      );

      return runTest(inherited.has(replacement).assert(isTrue) && inherited.has(startup).assert(isFalse));
    });

    test("children added by unsafeOnEnd are interrupted without being retained", () => {
      const child      = makeRawFiber<any, any>();
      const supervisor = new (class extends CountingSupervisor {
        unsafeOnEnd<E, A>(exit: Exit<E, A>, fiber: Fiber.Runtime<E, A>) {
          super.unsafeOnEnd(exit, fiber);
          (fiber as FiberRuntime<E, A>).addChild(child);
        }
      })();
      const refs   = FiberRefs(HashMap()).updateAs(FiberId.unsafeMake("init"), FiberRef.currentSupervisor, supervisor);
      const parent = makeRawFiber(RuntimeFlags.default, refs);

      parent.start(IO.unit);

      return (
        parent.isDone().assert(isTrue) &&
        supervisor.onEndCount.assert(strictEqualTo(1)) &&
        child.isInterrupted().assert(isTrue) &&
        parent.getChildren().has(child).assert(isFalse)
      );
    });
  });

  suite("cooperative yielding, FiberRef caching, and stack traces", () => {
    test("cooperative yielding respects RuntimeFlag.CooperativeYielding and dynamic currentMaxFiberOps", () => {
      const makeChain = (n: number): IO<never, never, number> => {
        let io: IO<never, never, number> = IO.succeedNow(0);
        for (let i = 0; i < n; i++) {
          io = io.flatMap((x) => IO.succeedNow(x + 1));
        }
        return io;
      };

      const initId         = FiberId.unsafeMake("init");
      const noYieldRuntime = new Runtime(
        Environment.empty,
        RuntimeFlags(RuntimeFlag.Interruption),
        FiberRefs(HashMap()).updateAs(initId, FiberRef.currentMaxFiberOps, 5),
      );
      const noYieldRes    = noYieldRuntime.unsafeRunOrFork(makeChain(50));
      const noYieldResult = noYieldRes.isRight().assert(isTrue);

      const yieldRefs = FiberRefs(HashMap()).updateAs(initId, FiberRef.currentMaxFiberOps, 5);
      const fiber     = makeRawFiber<never, number>(
        RuntimeFlags(RuntimeFlag.Interruption, RuntimeFlag.CooperativeYielding),
        yieldRefs,
      );
      const syncExit = fiber.start(makeChain(50));
      const yielded  = (syncExit === null).assert(isTrue);

      // Dynamic update of currentMaxFiberOps updates cached field immediately
      const bigFiber = makeRawFiber<never, number>(
        RuntimeFlags(RuntimeFlag.Interruption, RuntimeFlag.CooperativeYielding),
        yieldRefs,
      );
      bigFiber.setFiberRef(FiberRef.currentMaxFiberOps, 10000);
      const bigExit = bigFiber.start(makeChain(50));
      return (
        noYieldResult &&
        yielded &&
        (bigExit !== null && bigExit._tag === ExitTag.Success && bigExit.value === 50).assert(isTrue)
      );
    });

    test("deleteFiberRef and setFiberRefs keep cached FiberRef fields synchronized", () => {
      const initId    = FiberId.unsafeMake("init");
      const customSup = new CountingSupervisor();
      const customSch = new AsyncScheduler();
      const refs      = FiberRefs(HashMap())
        .updateAs(initId, FiberRef.currentMaxFiberOps, 42)
        .updateAs(initId, FiberRef.currentSupervisor, customSup)
        .updateAs(initId, FiberRef.currentScheduler, customSch)
        .updateAs(initId, FiberRef.interruptedCause, Cause.interrupt(initId));

      const fiber = makeRawFiber<never, void>();
      fiber.setFiberRefs(refs);
      const updated =
        ((fiber as any)._maxFiberOps as number).assert(strictEqualTo(42)) &&
        (fiber.getSupervisor() === customSup).assert(isTrue) &&
        ((fiber as any)._currentScheduler === customSch).assert(isTrue) &&
        fiber.isInterrupted().assert(isTrue);

      fiber.deleteFiberRef(FiberRef.currentMaxFiberOps);
      fiber.deleteFiberRef(FiberRef.currentSupervisor);
      fiber.deleteFiberRef(FiberRef.currentScheduler);
      fiber.deleteFiberRef(FiberRef.interruptedCause);
      return (
        updated &&
        ((fiber as any)._maxFiberOps as number).assert(strictEqualTo(FiberRef.currentMaxFiberOps.initial)) &&
        (fiber.getSupervisor() === Supervisor.none).assert(isTrue) &&
        ((fiber as any)._currentScheduler === FiberRef.currentScheduler.initial).assert(isTrue) &&
        fiber.isInterrupted().assert(isFalse)
      );
    });

    test("interrupt issued inside supervisor.unsafeOnEffect interrupts current op before async suspend", () => {
      const initId       = FiberId.unsafeMake("init");
      let interrupted    = false;
      let asyncEntered   = false;
      const interruptSup = new (class extends Supervisor<void> {
        readonly value = IO.unit;
        unsafeOnStart() {
          return;
        }
        unsafeOnEnd() {
          return;
        }
        unsafeOnEffect(fiber: Fiber.Runtime<any, any>) {
          if (!interrupted) {
            interrupted = true;
            (fiber as FiberRuntime<any, any>).tellInterrupt(Cause.interrupt(initId));
          }
        }
      })();

      const refs  = FiberRefs(HashMap()).updateAs(initId, FiberRef.currentSupervisor, interruptSup);
      const fiber = makeRawFiber<never, never>(RuntimeFlags(RuntimeFlag.Interruption, RuntimeFlag.OpSupervision), refs);

      const exit = fiber.start(
        IO.async<never, never, never>(() => {
          asyncEntered = true;
        }),
      );
      return asyncEntered.assert(isFalse) && (exit !== null && exit._tag === ExitTag.Failure).assert(isTrue);
    });

    test("throwing supervisor.unsafeOnEnd runs once and preserves original exit", () => {
      const initId = FiberId.unsafeMake("init");
      let calls    = 0;
      const badSup = new (class extends Supervisor<void> {
        readonly value = IO.unit;
        unsafeOnStart() {
          return;
        }
        unsafeOnEnd() {
          calls += 1;
          throw new Error("unsafeOnEnd boom");
        }
      })();

      const refs  = FiberRefs(HashMap()).updateAs(initId, FiberRef.currentSupervisor, badSup);
      const fiber = makeRawFiber<never, number>(RuntimeFlags.default, refs);
      const exit  = fiber.start(IO.succeedNow(99));

      return (
        calls.assert(strictEqualTo(1)) &&
        (exit !== null && exit._tag === ExitTag.Success && exit.value === 99).assert(isTrue)
      );
    });

    test("generateStackTrace skips popped frames and updateLastTrace preserves trace on undefined", () => {
      const fiber                = makeRawFiber<never, void>(RuntimeFlags.default);
      let captured: Trace | null = null;

      const buildDeep = (depth: number): IO<never, never, number> =>
        depth === 0
          ? IO.withFiberRuntime((f) => {
              // Trigger trace update with undefined via internal API
              (f as any).updateLastTrace(undefined);
              captured = f.generateStackTrace();
              return IO.succeedNow(0);
            })
          : buildDeep(depth - 1).flatMap((n) => IO.succeedNow(n + 1));

      fiber.start(buildDeep(40).asUnit);
      const capturedTrace =
        (captured !== null).assert(isTrue) && ((captured! as Trace).stackTrace.length > 0).assert(isTrue);

      // Push above index 128 then pop below 128 and inspect generateStackTrace
      const deepFiber            = makeRawFiber<never, void>(RuntimeFlags.default);
      let afterPop: Trace | null = null;
      const pushAndPop           = (n: number): IO<never, never, number> =>
        n === 0 ? IO.succeedNow(0) : pushAndPop(n - 1).flatMap((x) => IO.succeedNow(x + 1));
      deepFiber.start(
        pushAndPop(140).flatMap(() =>
          IO.withFiberRuntime((f) => {
            afterPop = f.generateStackTrace();
            return IO.unit;
          }),
        ),
      );
      const poppedTrace =
        (afterPop !== null).assert(isTrue) && (afterPop! as Trace).stackTrace.length.assert(strictEqualTo(0));

      const traceFiber = makeRawFiber<never, void>();
      (traceFiber as any).updateLastTrace("my-trace:10");
      (traceFiber as any).updateLastTrace(undefined);
      (traceFiber as any).updateLastTrace(null);
      (traceFiber as any).updateLastTrace("");
      return (
        capturedTrace && poppedTrace && ((traceFiber as any)._lastTrace as string).assert(strictEqualTo("my-trace:10"))
      );
    });
  });

  suite("observers, fatal error handling, and defect-loop protection", () => {
    test("observers fire in FIFO order and removeObserver works in O(1)", () => {
      const fiber                = makeRawFiber<never, number>();
      const order: Array<string> = [];

      const o1 = () => order.push("first");
      const o2 = () => order.push("second");
      const o3 = () => order.push("third");

      fiber.addObserver(o1);
      fiber.addObserver(o2);
      fiber.addObserver(o3);
      fiber.removeObserver(o2);

      fiber.start(IO.succeedNow(10));
      return order.assert(deepEqualTo(["first", "third"]));
    });

    test("fatal error invokes FiberRef.currentReportFatal", () => {
      const initId                   = FiberId.unsafeMake("init");
      const reported: Array<unknown> = [];
      const sentinel                 = new Error("fatal-boom");

      const refs = FiberRefs(HashMap())
        .updateAs(
          initId,
          FiberRef.currentIsFatal,
          IsFatal((t: unknown) => t === sentinel),
        )
        .updateAs(initId, FiberRef.currentReportFatal, (t: unknown): never => {
          reported.push(t);
          throw t;
        });

      const fiber = makeRawFiber<never, void>(RuntimeFlags.default, refs);
      let caught: unknown;
      try {
        fiber.start(
          IO.succeed(() => {
            throw sentinel;
          }),
        );
      } catch (error) {
        caught = error;
      }
      return (caught === sentinel).assert(isTrue) && reported.assert(deepEqualTo([sentinel]));
    });

    test("fatal async registration errors are reported exactly once", () => {
      const sentinel                 = new Error("fatal async registration");
      const reported: Array<unknown> = [];
      const initId                   = FiberId.unsafeMake("init");
      const refs                     = FiberRefs(HashMap())
        .updateAs(
          initId,
          FiberRef.currentIsFatal,
          IsFatal((t: unknown) => t === sentinel),
        )
        .updateAs(initId, FiberRef.currentReportFatal, (t: unknown): never => {
          reported.push(t);
          throw t;
        });
      const fiber = makeRawFiber(RuntimeFlags.default, refs);

      let caught: unknown;
      try {
        fiber.start(
          IO.async<never, never, void>(() => {
            throw sentinel;
          }),
        );
      } catch (error) {
        caught = error;
      }
      return (caught === sentinel).assert(isTrue) && reported.assert(deepEqualTo([sentinel]));
    });

    test("throwing observer on normal exit preserves _exitValue, fires unsafeOnEnd once, and notifies later observers", () => {
      const initId              = FiberId.unsafeMake("init");
      const supervisor          = new CountingSupervisor();
      const refs                = FiberRefs(HashMap()).updateAs(initId, FiberRef.currentSupervisor, supervisor);
      const fiber               = makeRawFiber<never, number>(RuntimeFlags.default, refs);
      const seen: Array<number> = [];

      fiber.addObserver(() => {
        throw new Error("observer boom");
      });
      fiber.addObserver((exit) => {
        if (exit._tag === ExitTag.Success) {
          seen.push(exit.value);
        }
      });

      fiber.start(IO.succeedNow(77));
      const exit = fiber.exitValue();
      return (
        (exit !== null && exit._tag === ExitTag.Success && exit.value === 77).assert(isTrue) &&
        supervisor.onEndCount.assert(strictEqualTo(1)) &&
        seen.assert(deepEqualTo([77]))
      );
    });

    test("endAbruptly awaits interrupted children, ends supervision once, and notifies remaining observers", async () => {
      const initId             = FiberId.unsafeMake("init");
      const startupSupervisor  = new CountingSupervisor();
      const throwingSupervisor = new ThrowingOpSupervisor();
      const refs               = FiberRefs(HashMap()).updateAs(initId, FiberRef.currentSupervisor, startupSupervisor);
      const fiber              = makeRawFiber<never, number>(
        RuntimeFlags(RuntimeFlag.Interruption, RuntimeFlag.OpSupervision),
        refs,
      );

      const observed: Array<boolean> = [];

      const child = makeRawFiber<any, any>();

      let release!: (_: IO<never, never, void>) => void;
      child.start(
        IO.uninterruptible(
          IO.async<never, never, void>((cb) => {
            release = cb;
          }),
        ),
      );
      fiber.addChild(child);

      fiber.addObserver(() => {
        throw new Error("observer failure");
      });
      fiber.addObserver((exit) => {
        observed.push(exit.isFailure());
      });

      const completed = new Promise<Exit<never, number>>((resolve) => fiber.addObserver(resolve));
      fiber.setFiberRef(FiberRef.currentSupervisor, throwingSupervisor);
      fiber.start(IO.succeedNow(42));
      const waiting =
        child.isInterrupted().assert(isTrue) &&
        fiber.isDone().assert(isFalse) &&
        startupSupervisor.onEndCount.assert(strictEqualTo(0)) &&
        throwingSupervisor.onEndCount.assert(strictEqualTo(0)) &&
        observed.assert(deepEqualTo([]));

      release(IO.unit);
      const exit            = await completed;
      const completedResult =
        exit.isFailure().assert(isTrue) &&
        child.isDone().assert(isTrue) &&
        fiber.isDone().assert(isTrue) &&
        startupSupervisor.onEndCount.assert(strictEqualTo(1)) &&
        startupSupervisor.onEndExits.assert(deepEqualTo([exit])) &&
        throwingSupervisor.onEndCount.assert(strictEqualTo(0)) &&
        observed.assert(deepEqualTo([true]));
      // Calling resume / tellInterrupt on the abruptly exited fiber must be a no-op
      fiber.resume(IO.succeedNow(99));
      return runTest(waiting && completedResult && observed.assert(deepEqualTo([true])));
    });
  });

  suite("Scheduler resilience and Runtime initialization", () => {
    test("AsyncScheduler recovers after a throwing task and preserves remaining tasks", async () => {
      const scheduler          = new AsyncScheduler();
      const ran: Array<string> = [];

      const done = new Promise<void>((resolve) => {
        scheduler.scheduleTask(() => {
          ran.push("before");
        });
        scheduler.scheduleTask(() => {
          ran.push("throw");
          throw new Error("scheduler task failure");
        });
        scheduler.scheduleTask(() => {
          ran.push("after");
          resolve();
        });
      });

      const errors: Array<unknown> = [];
      const onError = (e: unknown) => errors.push(e);
      process.once("uncaughtException", onError);
      try {
        await done;
      } finally {
        process.removeListener("uncaughtException", onError);
      }

      return runTest(ran.assert(deepEqualTo(["before", "throw", "after"])) && errors.length.assert(strictEqualTo(1)));
    });

    test("StagedScheduler.flush preserves remaining tasks and defers future tasks when a task throws", async () => {
      const scheduler          = new StagedScheduler();
      const ran: Array<string> = [];
      let resolveAfter!: () => void;
      let resolveDeferred!: () => void;

      const afterDone = new Promise<void>((resolve) => {
        resolveAfter = resolve;
      });
      const deferredDone = new Promise<void>((resolve) => {
        resolveDeferred = resolve;
      });

      scheduler.scheduleTask(() => {
        ran.push("before");
      });
      scheduler.scheduleTask(() => {
        ran.push("throw");
        throw new Error("staged task failure");
      });
      scheduler.scheduleTask(() => {
        ran.push("after");
        resolveAfter();
      });

      let caught: unknown;
      try {
        scheduler.flush();
      } catch (error) {
        caught = error;
      }
      const flushed =
        (caught instanceof Error && caught.message.includes("staged task failure")).assert(isTrue) &&
        ran.assert(deepEqualTo(["before", "throw"]));

      // Post-flush task must defer to defaultScheduler (not stay queued)
      scheduler.scheduleTask(() => {
        ran.push("deferred");
        resolveDeferred();
      });
      const deferred = ran.assert(deepEqualTo(["before", "throw"]));

      await Promise.all([afterDone, deferredDone]);
      return runTest(flushed && deferred && ran.assert(deepEqualTo(["before", "throw", "after", "deferred"])));
    });

    test("StagedScheduler bounds flushing and transfers remaining and future tasks in FIFO order", async () => {
      const scheduler          = new StagedScheduler();
      const ran: Array<number> = [];
      for (let i = 0; i < 1026; i++) {
        scheduler.scheduleTask(() => {
          ran.push(i);
        });
      }

      scheduler.flush();
      const flushed = ran.length.assert(strictEqualTo(1024));
      const done    = new Promise<void>((resolve) =>
        scheduler.scheduleTask(() => {
          ran.push(1026);
          resolve();
        }),
      );
      const deferred = ran.length.assert(strictEqualTo(1024));

      await done;
      return runTest(flushed && deferred && ran.assert(deepEqualTo(Array.from({ length: 1027 }, (_, i) => i))));
    });

    test("Runtime.unsafeRunOrFork stops flushing when the root completes with a yielding daemon", async () => {
      const runtime = new Runtime(Environment.empty, RuntimeFlags.default, FiberRefs(HashMap()));
      let daemon: Fiber.Runtime<never, never> | undefined;
      let runs      = 0;
      const result  = runtime.unsafeRunOrFork(
        IO.succeed(() => {
          runs += 1;
        }).forever.forkDaemon.flatMap((fiber) =>
          IO.succeed(() => {
            daemon = fiber;
          }),
        ),
      );

      try {
        const synchronous = result.isRight().assert(isTrue) && runs.assert(strictEqualTo(0));
        await Promise.resolve();
        await runTest(synchronous && (runs > 0).assert(isTrue));
      } finally {
        if (daemon !== undefined) {
          await runtime.unsafeRunPromise(daemon.interrupt);
        }
      }
    });

    test("Runtime.unsafeRunOrFork returns Left for a suspended root with a runnable daemon", async () => {
      const runtime = new Runtime(Environment.empty, RuntimeFlags.default, FiberRefs(HashMap()));
      let daemon: Fiber.Runtime<never, never> | undefined;
      let runs      = 0;
      const result  = runtime.unsafeRunOrFork(
        IO.succeed(() => {
          runs += 1;
        }).forever.forkDaemon.flatMap((fiber) => {
          daemon = fiber;
          return IO.never;
        }),
      );

      try {
        await runTest(result.isLeft().assert(isTrue) && (runs > 0).assert(isTrue) && (runs <= 1024).assert(isTrue));
      } finally {
        if (daemon !== undefined) {
          await runtime.unsafeRunPromise(daemon.interrupt);
        }
        await runtime.unsafeRunPromise(
          result.match(
            (fiber) => fiber.interrupt.asUnit,
            () => IO.unit,
          ),
        );
      }
    });

    test("Runtime.unsafeRun flushes StagedScheduler for yieldNow and fork", () => {
      const runtime = new Runtime(Environment.empty, RuntimeFlags.default, FiberRefs(HashMap()));
      const exit    = runtime.unsafeRun(
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const f   = Δ((IO.yieldNow > ref.set(42)).fork);
          Δ(f.join);
          return Δ(ref.get);
        }),
      );
      return exit.isSuccess().assert(isTrue) && (exit._tag === ExitTag.Success && exit.value === 42).assert(isTrue);
    });
  });

  suite("raceWith", () => {
    test.io(
      "winner callback executes exactly once",
      Do((Δ) => {
        const calls = Δ(Ref.make(0));
        const res   = Δ(
          IO.succeed("left").raceWith(
            IO.succeed("right"),
            (exit, loser) => calls.update((n) => n + 1) > loser.interrupt > IO.fromExitNow(exit).map((v) => `L:${v}`),
            (exit, loser) => calls.update((n) => n + 1) > loser.interrupt > IO.fromExitNow(exit).map((v) => `R:${v}`),
          ),
        );
        const count = Δ(calls.get);
        return count.assert(strictEqualTo(1)) && (res === "L:left" || res === "R:right").assert(isTrue);
      }),
    );
  });
});
