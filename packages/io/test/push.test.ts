import { FlattenStrategy, Push } from "@fncts/io/Push";
import { Ordered, Unordered } from "@fncts/io/Push/MergeStrategy";
import {
  FilterMapLoopIOOperator,
  fuse as fuseIOLoop,
  fuseIOOperatorBefore,
  fuseSyncOperatorBefore as fuseSyncBeforeIOLoop,
  LoopIOOperator,
} from "@fncts/io/Push/Operator/IOLoopOperator";
import { FilterIO, FilterMapIO, fuse as fuseIO, TapIO } from "@fncts/io/Push/Operator/IOOperator";
import { FilterMapLoopOperator, fuseSyncOperatorBefore, LoopOperator } from "@fncts/io/Push/Operator/LoopOperator";
import { Filter, FilterMap, fuse as fuseSync } from "@fncts/io/Push/Operator/SyncOperator";
import { Sink, withEarlyExit } from "@fncts/io/Push/Sink";
import { deepEqualTo } from "@fncts/test/control/Assertion";

suite("Push", () => {
  suite("observe", () => {
    test.io("collects emitted values", () =>
      Do((Δ) => {
        const values: Array<number> = [];
        Δ(Push.fromArray([1, 2, 3]).observe((n) => IO(values.push(n))));
        return values.assert(deepEqualTo([1, 2, 3]));
      }),
    );

    test.io("propagates typed stream errors instead of halting", () =>
      Push.failNow("boom")
        .observe(() => IO.unit)
        .result.map((exit) => exit.assert(fails(strictEqualTo("boom")))),
    );

    test.io("propagates callback errors and interrupts producer", () =>
      Do((Δ) => {
        const seen: Array<number> = [];
        const producer            = Push<never, never, number>(
          (sink) => sink.onSuccess(1) > sink.onSuccess(2) > sink.onSuccess(3),
        );
        const exit = Δ(
          producer.observe((n) =>
            IO.defer(() => {
              seen.push(n);
              return n === 2 ? IO.failNow("stop") : IO.unit;
            }),
          ).result,
        );
        return exit.assert(fails(strictEqualTo("stop"))) && seen.assert(deepEqualTo([1, 2]));
      }),
    );
  });

  suite("orElseCause", () => {
    test.io("recovers from failure and narrows error type", () =>
      Do((Δ) => {
        const recovered: Push<never, number, string> = Push.failNow("err").orElseCause(() => Push.succeedNow("ok"));
        const values: Array<string>                  = [];
        Δ(recovered.observe((s) => IO(values.push(s))));
        return values.assert(deepEqualTo(["ok"]));
      }),
    );
  });

  suite("combineLatest", () => {
    test.io("emits immutable snapshots", () =>
      Do((Δ) => {
        const firstSeen = Δ(Future.make<never, void>());
        const a         = Push<never, never, number>((sink) => sink.onSuccess(1) > firstSeen.await > sink.onSuccess(2));
        const b         = Push<never, never, number>((sink) => sink.onSuccess(10));
        const snapshots = Δ(Ref.make<Array<ReadonlyArray<number>>>([]));
        Δ(
          Push.combineLatest([a, b]).observe(
            (pair) => snapshots.update((arr) => [...arr, pair]) > firstSeen.succeed(undefined),
          ).scoped,
        );
        const result = Δ(snapshots.get);
        return (
          result.length.assert(strictEqualTo(2)) &&
          result[0].assert(deepEqualTo([1, 10])) &&
          result[1].assert(deepEqualTo([2, 10]))
        );
      }),
    );
  });

  suite("flattening strategies", () => {
    test.io("switchMap runs inside Scope", () =>
      Do((Δ) => {
        const out = Δ(Ref.make<Array<number>>([]));
        Δ(
          Push.fromArray([1, 2])
            .switchMap((n) => Push.succeedNow(n * 10))
            .observe((n) => out.update((arr) => [...arr, n])).scoped,
        );
        const result = Δ(out.get);
        return result.assert(strictEqualTo(result)) && result.includes(20).assert(isTrue);
      }),
    );

    test.io("flatMapUnbounded collects all inner streams inside Scope", () =>
      Do((Δ) => {
        const out = Δ(Ref.make<Array<number>>([]));
        Δ(
          Push.fromArray([1, 2, 3])
            .flatMapUnbounded((n) => Push.fromArray([n, n * 10]))
            .observe((n) => out.update((arr) => [...arr, n])).scoped,
        );
        const result = Δ(out.get);
        return result.length.assert(strictEqualTo(6));
      }),
    );

    test.io("FlattenStrategy.Bounded enforces concurrency limit", () =>
      Do((Δ) => {
        const active    = Δ(Ref.make(0));
        const maxActive = Δ(Ref.make(0));
        const out       = Δ(Ref.make<Array<number>>([]));
        Δ(
          Push.fromArray([1, 2, 3, 4])
            .flatMapWithStrategy(
              (n) =>
                Push.fromIO(
                  Do((Δ) => {
                    const cur = Δ(active.updateAndGet((x) => x + 1));
                    Δ(maxActive.update((m) => Math.max(m, cur)));
                    Δ(IO.yieldNow);
                    Δ(active.update((x) => x - 1));
                    return n;
                  }),
                ),
              FlattenStrategy.Bounded(2),
              ExecutionStrategy.concurrent,
            )
            .observe((n) => out.update((arr) => [...arr, n])).scoped,
        );
        const max    = Δ(maxActive.get);
        const result = Δ(out.get);
        return max.assert(isLessThanOrEqualTo(2)) && result.length.assert(strictEqualTo(4));
      }),
    );

    test.io("FlattenStrategy.Bounded rejects invalid capacities", () =>
      Do((Δ) => {
        const e0   = Δ(IO(() => FlattenStrategy.Bounded(0)).result);
        const eNeg = Δ(IO(() => FlattenStrategy.Bounded(-1)).result);
        const eDec = Δ(IO(() => FlattenStrategy.Bounded(1.5)).result);
        const eNaN = Δ(IO(() => FlattenStrategy.Bounded(Number.NaN)).result);
        return (
          (e0.isFailure() && e0.cause.isHalt()).assert(isTrue) &&
          (eNeg.isFailure() && eNeg.cause.isHalt()).assert(isTrue) &&
          (eDec.isFailure() && eDec.cause.isHalt()).assert(isTrue) &&
          (eNaN.isFailure() && eNaN.cause.isHalt()).assert(isTrue)
        );
      }),
    );

    test.io("FlattenStrategy.Exhaust works with renamed export", () =>
      Do((Δ) => {
        const out = Δ(Ref.make<Array<number>>([]));
        Δ(
          Push.fromArray([1, 2])
            .flatMapWithStrategy((n) => Push.succeedNow(n), FlattenStrategy.Exhaust, ExecutionStrategy.sequential)
            .observe((n) => out.update((arr) => [...arr, n])).scoped,
        );
        const result = Δ(out.get);
        return result.length.assert(isGreaterThanOrEqualTo(1));
      }),
    );
  });

  suite("MergeStrategy", () => {
    test.io("Ordered preserves order and does not deadlock when earlier stream interrupts", () =>
      Do((Δ) => {
        const out   = Δ(Ref.make<Array<string>>([]));
        const first = Push<never, never, string>(
          (sink) => sink.onSuccess("a1") > sink.onFailure(Cause.interrupt(FiberId.none)),
        );
        const second = Push.fromArray(["b1", "b2"]);
        Δ(
          Push.mergeWithStrategy([first, second], new Ordered(ExecutionStrategy.concurrent)).observe((s) =>
            out.update((arr) => [...arr, s]),
          ),
        );
        const result = Δ(out.get);
        return result.assert(deepEqualTo(["a1", "b1", "b2"]));
      }),
    );

    test.io("Unordered suppresses interrupt-only causes", () =>
      Do((Δ) => {
        const out      = Δ(Ref.make<Array<string>>([]));
        const failures = Δ(Ref.make<Array<Cause<never>>>([]));
        const first    = Push<never, never, string>((sink) => sink.onFailure(Cause.interrupt(FiberId.none)));
        const second   = Push.succeedNow("ok");
        Δ(
          Push.mergeWithStrategy([first, second], new Unordered(ExecutionStrategy.concurrent)).run(
            Sink.unsafeMake(
              (s) => out.update((arr) => [...arr, s]),
              (c) => failures.update((arr) => [...arr, c]),
            ),
          ),
        );
        const values = Δ(out.get);
        const errs   = Δ(failures.get);
        return values.assert(deepEqualTo(["ok"])) && errs.length.assert(strictEqualTo(0));
      }),
    );
  });

  suite("Sink.withEarlyExit", () => {
    test.io("suppresses emissions after earlyExit and stops producer", () =>
      Do((Δ) => {
        const out   = Δ(Ref.make<Array<number>>([]));
        const after = Δ(Ref.make(false));
        const sink  = Sink.unsafeMake<never, never, number>(
          (n) => out.update((arr) => [...arr, n]),
          () => IO.unit,
        );
        Δ(
          withEarlyExit(sink, (s) =>
            Do((Δ) => {
              Δ(s.onSuccess(1));
              Δ(s.earlyExit);
              Δ(s.onSuccess(2));
              Δ(IO.yieldNow);
              Δ(after.set(true));
            }),
          ),
        );
        const values   = Δ(out.get);
        const ranAfter = Δ(after.get);
        return values.assert(deepEqualTo([1])) && ranAfter.assert(isFalse);
      }),
    );

    test.io("forwards failure and terminates without hanging", () =>
      Do((Δ) => {
        const captured = Δ(Ref.make<Maybe<Cause<string>>>(Nothing()));
        const sink     = Sink.unsafeMake<never, string, number>(
          () => IO.unit,
          (c) => captured.set(Just(c)),
        );
        Δ(withEarlyExit(sink, () => IO.failNow("oops")));
        const c = Δ(captured.get);
        return c.isJust().assert(isTrue);
      }),
    );
  });

  suite("Push.schedule", () => {
    test.io("stops repeating when input IO fails", () =>
      Do((Δ) => {
        const count  = Δ(Ref.make(0));
        const io     = count.updateAndGet((n) => n + 1).flatMap((n) => (n === 2 ? IO.failNow("boom") : IO.succeedNow(n)));
        const out    = Δ(Ref.make<Array<number>>([]));
        const exit   = Δ(Push.schedule(io, Schedule.recurs(5)).observe((n) => out.update((arr) => [...arr, n])).result);
        const runs   = Δ(count.get);
        const values = Δ(out.get);
        return (
          exit.assert(fails(strictEqualTo("boom"))) && runs.assert(strictEqualTo(2)) && values.assert(deepEqualTo([1]))
        );
      }),
    );
  });

  suite("Operator fusion", () => {
    test("SyncOperator.fuse combines both Filter predicates", () => {
      const fused = fuseSync(
        Filter((n: number) => n > 0),
        Filter((n: number) => n % 2 === 0),
      );
      if (fused._tag !== "Filter") {
        return false.assert(isTrue);
      }
      return fused.f(-2).assert(isFalse) && fused.f(3).assert(isFalse) && fused.f(4).assert(isTrue);
    });

    test("LoopOperator.fuseSyncOperatorBefore skips state update when Filter rejects", () => {
      const loopOp = LoopOperator<number, number, number>(0, (acc, n) => [acc + n, acc + n]);
      const fused  = fuseSyncOperatorBefore(Filter((n: number) => n % 2 === 0))(loopOp);
      if (fused._tag !== "FilterMapLoop") {
        return false.assert(isTrue);
      }
      const [r1, s1] = fused.f(0, 3);
      const [r2, s2] = fused.f(s1, 4);
      return (
        r1.assert(isNothing) &&
        (s1 as number).assert(strictEqualTo(0)) &&
        r2.assert(isJust(strictEqualTo(4))) &&
        (s2 as number).assert(strictEqualTo(4))
      );
    });

    test("LoopOperator.fuseSyncOperatorBefore handles Filter before FilterMapLoop with non-inverted condition", () => {
      const fmLoop = FilterMapLoopOperator<number, number, number>(0, (acc, n) => [Just(acc + n), acc + n]);
      const fused  = fuseSyncOperatorBefore(Filter((n: number) => n > 0))(fmLoop);
      if (fused._tag !== "FilterMapLoop") {
        return false.assert(isTrue);
      }
      const [r1, s1] = fused.f(0, -5);
      const [r2, s2] = fused.f(s1, 5);
      return (
        r1.assert(isNothing) &&
        (s1 as number).assert(strictEqualTo(0)) &&
        r2.assert(isJust(strictEqualTo(5))) &&
        (s2 as number).assert(strictEqualTo(5))
      );
    });

    test("LoopOperator.fuseSyncOperatorBefore passes unwrapped value in FilterMap + FilterMapLoop", () => {
      const fmLoop = FilterMapLoopOperator<number, number, number>(0, (acc, n) => [Just(acc + n), acc + n]);
      const fused  = fuseSyncOperatorBefore(FilterMap((s: string) => (s === "ok" ? Just(7) : Nothing())))(fmLoop);
      if (fused._tag !== "FilterMapLoop") {
        return false.assert(isTrue);
      }
      const [r1, s1] = fused.f(0, "no");
      const [r2, s2] = fused.f(s1, "ok");
      return (
        r1.assert(isNothing) &&
        (s1 as number).assert(strictEqualTo(0)) &&
        r2.assert(isJust(strictEqualTo(7))) &&
        (s2 as number).assert(strictEqualTo(7))
      );
    });

    test.io("IOOperator.fuse short-circuits FilterIO + TapIO and FilterIO + FilterIO", () =>
      Do((Δ) => {
        const tapped = Δ(Ref.make<Array<number>>([]));
        const ft     = fuseIO(
          FilterIO((n: number) => IO.succeedNow(n > 0)),
          TapIO((n: number) => tapped.update((arr) => [...arr, n])),
        );
        const ft1 = Δ((ft as FilterIO<never, never, number>).f(-1));
        const ft2 = Δ((ft as FilterIO<never, never, number>).f(2));
        const t   = Δ(tapped.get);

        const checked = Δ(Ref.make<Array<number>>([]));
        const ff      = fuseIO(
          FilterIO((n: number) => IO.succeedNow(n > 0)),
          FilterIO((n: number) => checked.update((arr) => [...arr, n]).as(n % 2 === 0)),
        );
        const ff1 = Δ((ff as FilterIO<never, never, number>).f(-2));
        const ff2 = Δ((ff as FilterIO<never, never, number>).f(4));
        const c   = Δ(checked.get);

        const fmt = fuseIO(
          FilterMapIO((n: number) => IO.succeedNow(n > 0 ? Just(n * 10) : Nothing())),
          TapIO(() => IO.unit),
        );
        const fmt1 = Δ((fmt as FilterMapIO<never, never, number, number>).f(3));

        return (
          ft1.assert(isFalse) &&
          ft2.assert(isTrue) &&
          t.assert(deepEqualTo([2])) &&
          ff1.assert(isFalse) &&
          ff2.assert(isTrue) &&
          c.assert(deepEqualTo([4])) &&
          fmt1.assert(deepEqualTo(Just(30)))
        );
      }),
    );

    test.io("IOLoopOperator fusion wraps Nothing in IO and returns FilterMapLoopIO", () => {
      const op1 = FilterMapLoopIOOperator<number, number, never, never, number>(0, (acc, n) =>
        IO.succeedNow([n > 0 ? Just(n) : Nothing(), acc + 1]),
      );
      const op2 = LoopIOOperator<number, number, never, never, number>(0, (acc, n) =>
        IO.succeedNow([acc + n, acc + n]),
      );
      const fused = fuseIOLoop(op1, op2);
      if (fused._tag !== "FilterMapLoopIO") {
        return IO.succeedNow(false.assert(isTrue));
      }
      const syncFiltered = fuseSyncBeforeIOLoop(
        op2,
        Filter((n: number) => n > 0),
      );
      if (syncFiltered._tag !== "FilterMapLoopIO") {
        return IO.succeedNow(false.assert(isTrue));
      }
      const ioFiltered = fuseIOOperatorBefore(FilterIO((n: number) => IO.succeedNow(n > 0)))(op2);
      if (ioFiltered._tag !== "FilterMapLoopIO") {
        return IO.succeedNow(false.assert(isTrue));
      }
      return Do((Δ) => {
        const [r1, s1]   = Δ(fused.f(fused.seed, -1));
        const [r2, s2]   = Δ(fused.f(s1, 5));
        const [sr1, ss1] = Δ(syncFiltered.f(syncFiltered.seed, -1));
        const [sr2, ss2] = Δ(syncFiltered.f(ss1, 5));
        const [ir1, is1] = Δ(ioFiltered.f(ioFiltered.seed, -1));
        const [ir2, is2] = Δ(ioFiltered.f(is1, 5));

        return (
          r1.assert(isNothing) &&
          r2.assert(isJust(strictEqualTo(5))) &&
          s2[1].assert(strictEqualTo(5)) &&
          sr1.assert(isNothing) &&
          (ss1 as number).assert(strictEqualTo(0)) &&
          sr2.assert(isJust(strictEqualTo(5))) &&
          (ss2 as number).assert(strictEqualTo(5)) &&
          ir1.assert(isNothing) &&
          (is1 as number).assert(strictEqualTo(0)) &&
          ir2.assert(isJust(strictEqualTo(5))) &&
          (is2 as number).assert(strictEqualTo(5))
        );
      });
    });
  });
});
