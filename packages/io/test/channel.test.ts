import type { AsyncInputProducer } from "@fncts/io/Channel/internal/AsyncInputProducer";

import "@fncts/io/Channel/api/interruptWhen";
import "@fncts/io/Channel/api/mapOutConcurrentIO";
import "@fncts/io/Channel/api/mergeAll";
import "@fncts/io/Channel/api/mergeAllWith";
import "@fncts/io/Channel/api/mergeWith";
import "@fncts/io/Channel/api/run";
import "@fncts/io/Channel/api/runCollect";
import "@fncts/io/Channel/api/runDrain";
import "@fncts/io/Channel/api/runScoped";
import "@fncts/io/Channel/api/toPull";

import { identity } from "@fncts/base/data/function";
import { ChildExecutorDecision } from "@fncts/io/Channel/ChildExecutorDecision";
import { ChannelExecutor, readUpstream } from "@fncts/io/Channel/internal/ChannelExecutor";
import * as State from "@fncts/io/Channel/internal/ChannelState";
import { MergeDecision } from "@fncts/io/Channel/internal/MergeDecision";
import { makeSingleProducerAsyncInput } from "@fncts/io/Channel/internal/SingleProducerAsyncInput";
import { UpstreamPullStrategy } from "@fncts/io/Channel/UpstreamPullStrategy";
import { containsCause, deepEqualTo, halts } from "@fncts/test/control/Assertion";

function refReader<T>(ref: Ref<List<T>>): Channel<never, unknown, unknown, unknown, never, T, void> {
  return Channel.fromIO(() =>
    ref.modify((list) =>
      list.isNonEmpty() ? ([Just(list.head), list.tail] as const) : ([Nothing(), List.empty<T>()] as const),
    ),
  ).flatMap((opt) =>
    opt.match(
      () => Channel.unit,
      (i) => Channel.writeNow(i) > refReader(ref),
    ),
  );
}

function refWriter<T>(ref: Ref<List<T>>): Channel<never, unknown, T, unknown, never, never, void> {
  return Channel.readWith(
    (inp: T) => Channel.fromIO(ref.update((list) => list.prepend(inp))) > refWriter(ref),
    () => Channel.unit,
    () => Channel.unit,
  );
}

function mapper<T, U>(f: (t: T) => U): Channel<never, unknown, T, unknown, never, U, void> {
  return Channel.readWith(
    (inp: T) => Channel.writeNow(f(inp)) > mapper(f),
    () => Channel.unit,
    () => Channel.unit,
  );
}

function makeTestAsyncInput<Err, Elem, Done>() {
  return Queue.makeUnbounded<Either<Exit<Err, Done>, Elem>>().map((queue) => {
    const producer: AsyncInputProducer<Err, Elem, Done> = {
      emit: (el) => queue.offer(Either.right(el)),
      done: (a) => queue.offer(Either.left(Exit.succeed(a))),
      error: (cause) => queue.offer(Either.left(Exit.failCause(cause))),
      awaitRead: IO.unit,
    };
    return [producer, Channel.fromQueue(queue)] as const;
  });
}

suite("ChannelExecutor", () => {
  suite("Bridge (embedInput)", () => {
    test.io(
      "runs wrapped channel when input is null",
      Do((Δ) => {
        const [producer, channel] = Δ(makeTestAsyncInput<string, number, string>());
        const fiber               = Δ((producer.emit(1) > producer.emit(2) > producer.done("ok")).fork);
        const [elems, done]       = Δ(
          (channel.embedInput(producer) as Channel<never, unknown, unknown, unknown, string, number, string>)
            .runCollect,
        );
        Δ(fiber.join);
        return elems.toArray.assert(deepEqualTo([1, 2])) && done.assert(strictEqualTo("ok"));
      }),
    );

    test.io(
      "bridges piped upstream elements and done value",
      Do((Δ) => {
        const [producer, channel] = Δ(makeTestAsyncInput<string, number, string>());
        const upstream            = Channel.writeAll([10, 20, 30]).as("done");
        const [elems, done]       = Δ(upstream.pipeTo(channel.embedInput(producer)).runCollect);
        return elems.toArray.assert(deepEqualTo([10, 20, 30])) && done.assert(strictEqualTo("done"));
      }),
    );

    test.io(
      "handles upstream ending immediately with Done before emitting",
      Do((Δ) => {
        const [producer, channel] = Δ(makeTestAsyncInput<string, number, string>());
        const [elems, done]       = Δ(Channel.endNow("empty").pipeTo(channel.embedInput(producer)).runCollect);
        return elems.toArray.assert(deepEqualTo([])) && done.assert(strictEqualTo("empty"));
      }),
    );

    test.io(
      "forwards upstream failure cause to wrapped channel",
      Do((Δ) => {
        const [producer, channel] = Δ(makeTestAsyncInput<string, number, string>());
        const exit                = Δ(Channel.failNow("boom").pipeTo(channel.embedInput(producer)).runCollect.result);
        return exit.assert(fails(strictEqualTo("boom")));
      }),
    );
  });

  suite("readUpstream effect failure handling", () => {
    test.io(
      "does not re-poll upstream after onEffect fails and calls onDone with failure",
      Do((Δ) => {
        const doneRef      = Δ(Ref.make<Exit<any, any> | null>(null));
        let pulls          = 0;
        const fakeUpstream = {
          run: () => {
            pulls += 1;
            return new State.Effect(IO.unit);
          },
          getDone: () => Exit.unit,
          getEmit: () => undefined,
        } as unknown as ChannelExecutor<never, unknown, unknown, unknown, unknown, unknown, unknown>;

        const read = new State.Read<never, string>(
          fakeUpstream,
          () => IO.failCause(Cause.fail("effect-fail")) as any,
          () => null,
          (exit) => {
            return doneRef.set(exit) as any;
          },
        );

        const contRef = Δ(Ref.make(false));
        Δ(
          readUpstream(
            read,
            () => contRef.set(true),
            () => IO.unit,
          ),
        );

        const receivedDone = Δ(doneRef.get);
        const contCalled   = Δ(contRef.get);

        return (
          pulls.assert(strictEqualTo(1)) &&
          contCalled.assert(isTrue) &&
          (receivedDone !== null && receivedDone.isFailure()).assert(isTrue)
        );
      }),
    );

    test.io(
      "routes doneEffect failure to onFailure when onEffect fails",
      Do((Δ) => {
        let pulls          = 0;
        const caughtRef    = Δ(Ref.make<Cause<any> | null>(null));
        const fakeUpstream = {
          run: () => {
            pulls += 1;
            return new State.Effect(IO.unit);
          },
          getDone: () => Exit.unit,
          getEmit: () => undefined,
        } as unknown as ChannelExecutor<never, unknown, unknown, unknown, unknown, unknown, unknown>;

        const read = new State.Read<never, string>(
          fakeUpstream,
          () => IO.failCause(Cause.fail("effect-fail")) as any,
          () => null,
          () => IO.failCause(Cause.halt("cleanup-defect")) as any,
        );

        Δ(
          readUpstream(
            read,
            () => IO.unit,
            (cause) => caughtRef.set(cause),
          ),
        );

        const caughtCause = Δ(caughtRef.get);
        return (
          pulls.assert(strictEqualTo(1)) &&
          (caughtCause !== null && caughtCause.defects.toArray.includes("cleanup-defect")).assert(isTrue)
        );
      }),
    );

    test.io(
      "routes doneEffect failure to onFailure when readStack is non-empty",
      Do((Δ) => {
        let innerPulls  = 0;
        const fakeInner = {
          run: () => {
            innerPulls += 1;
            return new State.Effect(IO.unit);
          },
          getDone: () => Exit.unit,
          getEmit: () => undefined,
        } as unknown as ChannelExecutor<never, unknown, unknown, unknown, unknown, unknown, unknown>;

        const innerRead = new State.Read<never, string>(
          fakeInner,
          () => IO.failCause(Cause.fail("inner-effect-fail")) as any,
          () => null,
          () => IO.failCause(Cause.halt("inner-done-defect")) as any,
        );

        const fakeOuter = {
          run: () => innerRead,
          getDone: () => Exit.unit,
          getEmit: () => undefined,
        } as unknown as ChannelExecutor<never, unknown, unknown, unknown, unknown, unknown, unknown>;

        const outerRead = new State.Read<never, string>(
          fakeOuter,
          () => IO.unit,
          () => null,
          () => null,
        );

        const caughtRef = Δ(Ref.make<Cause<any> | null>(null));
        Δ(
          readUpstream(
            outerRead,
            () => IO.unit,
            (cause) => caughtRef.set(cause),
          ),
        );

        const caught = Δ(caughtRef.get);
        return (
          innerPulls.assert(strictEqualTo(1)) &&
          (caught !== null && caught.defects.toArray.includes("inner-done-defect")).assert(isTrue)
        );
      }),
    );

    test.io(
      "forwards upstream Effect failure through Bridge without re-polling upstream",
      Do((Δ) => {
        const [producer, channel] = Δ(makeTestAsyncInput<string, number, unknown>());
        const afterFailure        = Δ(Ref.make(false));
        const child = (n: number) => Channel.writeNow(n).ensuring(n === 1 ? IO.halt("bridge-close-boom") : IO.unit);
        const upstream            = Channel.writeNow(1) > Channel.fromIO(IO.unit) > Channel.fromIO(afterFailure.set(true)) > Channel.writeNow(2);
        const piped               = upstream.as("done").concatMap(child).pipeTo(channel.embedInput(producer));
        const exit                = Δ(piped.runCollect.result);
        const ranAfter            = Δ(afterFailure.get);
        return (
          (exit.isFailure() && exit.cause.defects.toArray.includes("bridge-close-boom")).assert(isTrue) &&
          ranAfter.assert(isFalse)
        );
      }),
    );
  });

  suite("DrainChildExecutors.close defect propagation", () => {
    test.io(
      "propagates defects from child and upstream finalizers when interrupted during DrainChildExecutors",
      Do((Δ) => {
        const started = Δ(Future.make<never, void>());
        const block   = Δ(Future.make<never, void>());

        // Queue trace with PullAfterAllEnqueued + Yield:
        // 1) pull 1 -> child1 emits 1 -> yields -> [null, child1]
        // 2) pull 2 -> child2 emits 2 -> yields -> [child1, null, child2]
        // 3) dequeue child1 -> emits 11 -> yields -> [null, child2, child1]
        // 4) dequeue null -> upstream Done -> DrainChildExecutors([child2, child1, null])
        // 5) dequeue child2 -> blocks on started/block while child1 + upstream are in DrainChildExecutors
        const ch = Channel.writeAll([1, 2])
          .ensuring(IO.halt("upstream-drain-defect"))
          .concatMapWithCustom(
            (n) => {
              if (n === 1) {
                return (Channel.writeNow(1) > Channel.writeNow(11)).ensuring(IO.halt("child1-drain-defect"));
              }
              return (Channel.writeNow(2) > Channel.fromIO(started.succeed(undefined) > block.await)).ensuring(
                IO.halt("child2-drain-defect"),
              );
            },
            () => undefined,
            () => undefined,
            () => UpstreamPullStrategy.PullAfterAllEnqueued(Nothing()),
            () => ChildExecutorDecision.Yield,
          );

        const fiber = Δ(IO.scoped(ch.drain.runScoped).fork);
        Δ(started.await);
        const exit    = Δ(fiber.interrupt);
        const defects = exit.isFailure() ? exit.cause.defects.toArray : [];
        return (
          defects.includes("child1-drain-defect").assert(isTrue) &&
          defects.includes("child2-drain-defect").assert(isTrue) &&
          defects.includes("upstream-drain-defect").assert(isTrue)
        );
      }),
    );
  });

  suite("drainChildExecutors single close and combineWithChildResult", () => {
    test.io(
      "runs last child finalizer once and combines child done values with upstream done value",
      Do((Δ) => {
        const closedRef = Δ(Ref.make<ReadonlyArray<number>>([]));

        const ch = Channel.writeAll([1, 2])
          .as(100)
          .concatMapWithCustom(
            (n) =>
              Channel.writeNow(n * 10)
                .as(n)
                .ensuring(closedRef.update((arr) => [...arr, n])),
            (a: number, b: number) => a + b,
            (childDone: number, upstreamDone: number) => [childDone, upstreamDone] as const,
            () => UpstreamPullStrategy.PullAfterAllEnqueued(Nothing()),
            () => ChildExecutorDecision.Yield,
          );

        const [elems, done] = Δ(ch.runCollect);
        const closed        = Δ(closedRef.get);
        return (
          elems.toArray.assert(deepEqualTo([10, 20])) &&
          done.assert(deepEqualTo([3, 100] as const)) &&
          closed.length.assert(strictEqualTo(2)) &&
          closed.includes(1).assert(isTrue) &&
          closed.includes(2).assert(isTrue)
        );
      }),
    );

    test.io(
      "preserves failure Exit without calling combineWithChildResult",
      Do((Δ) => {
        let combineCalled = false;
        const ch          = Channel.writeAll([1, 2])
          .zipRight(Channel.failNow("upstream-err"))
          .concatMapWithCustom(
            (n) => Channel.writeNow(n).as(n),
            (a: number, b: number) => a + b,
            (childDone: number, upstreamDone: number) => {
              combineCalled = true;
              return [childDone, upstreamDone] as const;
            },
            () => UpstreamPullStrategy.PullAfterAllEnqueued(Nothing()),
            () => ChildExecutorDecision.Yield,
          );

        const exit = Δ(ch.runCollect.result);
        return exit.assert(fails(strictEqualTo("upstream-err"))) && combineCalled.assert(isFalse);
      }),
    );
  });

  suite("Preserving upstream exit during child draining", () => {
    test.io(
      "retains failure Exit when upstream onEffect fails while a child is queued",
      Do((Δ) => {
        const child1Closed           = Δ(Ref.make(false));
        const upstreamEffectRan      = Δ(Ref.make(false));
        const emitted: Array<number> = [];
        // Trace:
        // 1) pull 1 -> child1 emits 1 -> yields -> [null, child1]
        // 2) dequeue null -> pull 2 -> child2 completes immediately with dying finalizer -> closeLastSubstream set
        // 3) dequeue child1 -> child1 emits 11 -> yields -> [null, child1]
        // 4) dequeue null -> upstream yields State.Effect -> onEffect fails with closeLastSubstream
        //    while child1 is still queued in activeChildExecutors and upstreamExecutor.getDone() is null
        // 5) DrainChildExecutors drains child1 (closing it) and completes with child2-close-defect
        const ch = (
          Channel.writeNow(1) >
          Channel.writeNow(2) >
          Channel.fromIO(() => upstreamEffectRan.set(true))
        ).concatMapWithCustom(
          (n) => {
            if (n === 1) {
              return (Channel.writeNow(1) > Channel.writeNow(11)).ensuring(child1Closed.set(true));
            }
            return Channel.unit.ensuring(IO.halt("child2-close-defect"));
          },
          () => undefined,
          () => undefined,
          () => UpstreamPullStrategy.PullAfterAllEnqueued(Nothing()),
          (el) => {
            emitted.push(el);
            return ChildExecutorDecision.Yield;
          },
        );

        const exit   = Δ(ch.runCollect.result);
        const closed = Δ(child1Closed.get);
        const ran    = Δ(upstreamEffectRan.get);
        return (
          exit.isFailure().assert(isTrue) &&
          (exit.isFailure() && exit.cause.defects.toArray.includes("child2-close-defect")).assert(isTrue) &&
          emitted.assert(deepEqualTo([1, 11])) &&
          closed.assert(isTrue) &&
          ran.assert(isFalse)
        );
      }),
    );
  });

  suite("Child substream finalizer retention and cleanup", () => {
    test.io(
      "runs every child finalizer once when children finish back-to-back without an upstream pull",
      Do((Δ) => {
        const closedRef = Δ(Ref.make<ReadonlyArray<number>>([]));

        // Queue reaches [child2, child1, null, child3], so child2 and child1 finish back-to-back
        // with no null/upstream pull between them, exercising combineFinalizers with two non-null finalizers.
        const ch = Channel.writeAll([1, 2, 3]).concatMapWithCustom(
          (n) => {
            const body = n === 1 ? Channel.writeNow(1) > Channel.writeNow(11) : Channel.writeNow(n);
            return body.ensuring(closedRef.update((arr) => [...arr, n]));
          },
          () => undefined,
          () => undefined,
          () => UpstreamPullStrategy.PullAfterAllEnqueued(Nothing()),
          () => ChildExecutorDecision.Yield,
        );

        Δ(ch.runCollect);
        const closed = Δ(closedRef.get);
        return (
          closed.length.assert(strictEqualTo(3)) &&
          closed.includes(1).assert(isTrue) &&
          closed.includes(2).assert(isTrue) &&
          closed.includes(3).assert(isTrue)
        );
      }),
    );

    test.io(
      "closes pending closeLastSubstream when a queued sibling fails and catchAllCause starts another ConcatAll",
      Do((Δ) => {
        const closedRef = Δ(Ref.make<ReadonlyArray<string>>([]));

        // Queue reaches [child2, child1, null, child3]:
        // child2 finishes -> closeLastSubstream is non-null -> child1 fails before null is dequeued
        // -> handleSubexecFailure captures & clears closeLastSubstream before catchAllCause starts a new ConcatAll.
        const ch = Channel.writeAll([1, 2, 3])
          .concatMapWithCustom(
            (n) => {
              if (n === 1) {
                return (Channel.writeNow(1) > Channel.writeNow(11) > Channel.failNow("child1-fail")).ensuring(
                  closedRef.update((arr) => [...arr, "child1"]),
                );
              }
              return Channel.writeNow(n).ensuring(closedRef.update((arr) => [...arr, `child${n}`]));
            },
            () => undefined,
            () => undefined,
            () => UpstreamPullStrategy.PullAfterAllEnqueued(Nothing()),
            () => ChildExecutorDecision.Yield,
          )
          .catchAllCause(() => Channel.writeNow(99).concatMap((n) => Channel.writeNow(n)));

        const [elems] = Δ(ch.runCollect);
        const closed  = Δ(closedRef.get);
        return (
          elems.toArray.assert(deepEqualTo([1, 2, 11, 3, 99])) &&
          closed.includes("child1").assert(isTrue) &&
          closed.includes("child2").assert(isTrue) &&
          closed.includes("child3").assert(isTrue)
        );
      }),
    );

    test.io(
      "executes pending closeLastSubstream when interrupted after child finishes before next upstream pull",
      Do((Δ) => {
        const closedRef = Δ(Ref.make<ReadonlyArray<string>>([]));
        const ready     = Δ(Future.make<never, void>());
        const block     = Δ(Future.make<never, void>());

        // Queue reaches [child2, child1, null, child3]:
        // child2 finishes -> closeLastSubstream holds child2's finalizer (no upstream pull clears it)
        // -> child1 blocks on ready/block -> fiber.interrupt invokes ChannelExecutor.close with non-null closeLastSubstream.
        const ch = Channel.writeAll([1, 2, 3]).concatMapWithCustom(
          (n) => {
            if (n === 1) {
              return (
                Channel.writeNow(1) >
                Channel.writeNow(11) >
                Channel.fromIO(ready.succeed(undefined) > block.await)
              ).ensuring(closedRef.update((arr) => [...arr, "child1"]));
            }
            return Channel.writeNow(n).ensuring(closedRef.update((arr) => [...arr, `child${n}`]));
          },
          () => undefined,
          () => undefined,
          () => UpstreamPullStrategy.PullAfterAllEnqueued(Nothing()),
          () => ChildExecutorDecision.Yield,
        );

        const fiber = Δ(IO.scoped(ch.drain.runScoped).fork);
        Δ(ready.await);
        Δ(fiber.interrupt);
        const closed = Δ(closedRef.get);
        return (
          closed.includes("child1").assert(isTrue) &&
          closed.includes("child2").assert(isTrue) &&
          closed.includes("child3").assert(isTrue)
        );
      }),
    );

    test.io(
      "nested ConcatAll stops at first inner child whose finalizer dies",
      Do((Δ) => {
        const childBClosed = Δ(Ref.make(false));
        const inner        = (
          Channel.writeNow(1) >
          Channel.fromIO(() => IO.unit) >
          Channel.writeNow(2) >
          Channel.fromIO(() => IO.unit)
        ).concatMap((n) => Channel.writeNow(n).ensuring(n === 1 ? IO.halt("childA-boom") : childBClosed.set(true)));
        const outer = inner.concatMap((n) => Channel.writeNow(n));

        const exit   = Δ(outer.runDrain.result);
        const closed = Δ(childBClosed.get);
        return (
          closed.assert(isFalse) &&
          (exit.isFailure() && exit.cause.defects.toArray.includes("childA-boom")).assert(isTrue)
        );
      }),
    );
  });

  suite("Finalizer defect handling in doneSucceed and doneHalt", () => {
    test.io(
      "routes finalizer defect in doneSucceed to outer catchAllCause",
      Do((Δ) => {
        const caughtRef = Δ(Ref.make<Cause<any> | null>(null));
        Δ(
          Channel.succeedNow(1)
            .ensuring(IO.halt("succeed-boom"))
            .catchAllCause((cause) => Channel.fromIO(caughtRef.set(cause))).runDrain,
        );
        const caught = Δ(caughtRef.get);
        return (caught !== null && caught.defects.toArray.includes("succeed-boom")).assert(isTrue);
      }),
    );

    test.io(
      "combines original cause and finalizer defect sequentially in doneHalt",
      Do((Δ) => {
        const caughtRef = Δ(Ref.make<Cause<any> | null>(null));
        Δ(
          Channel.failNow("orig-err")
            .ensuring(IO.halt("halt-boom"))
            .catchAllCause((cause) => Channel.fromIO(caughtRef.set(cause))).runDrain,
        );
        const caught = Δ(caughtRef.get);
        return (
          caught !== null &&
          caught.failures.toArray.includes("orig-err") &&
          caught.defects.toArray.includes("halt-boom")
        ).assert(isTrue);
      }),
    );
  });

  suite("Environment scoping for ensuring finalizers", () => {
    test.io(
      "each ensuring finalizer sees the Environment active at registration time",
      Do((Δ) => {
        const EnvTag  = Tag<string>();
        const seenRef = Δ(Ref.make<ReadonlyArray<string>>([]));

        const innerEnv = Environment.empty.add("inner", EnvTag);
        const outerEnv = Environment.empty.add("outer", EnvTag);

        const ch = Channel.unit
          .ensuring(IO.service(EnvTag).flatMap((v) => seenRef.update((arr) => [...arr, `inner:${v}`])))
          .provideEnvironment(innerEnv)
          .ensuring(IO.service(EnvTag).flatMap((v) => seenRef.update((arr) => [...arr, `outer:${v}`])))
          .provideEnvironment(outerEnv);

        Δ(ch.runDrain);
        const seen = Δ(seenRef.get);
        return seen.assert(deepEqualTo(["inner:inner", "outer:outer"]));
      }),
    );
  });

  suite("Unpiped Read termination", () => {
    test.io(
      "terminates with undefined when input is null",
      Do((Δ) => {
        const result = Δ(
          IO.scoped(Channel.readWith((_: unknown) => Channel.unit, Channel.failNow, Channel.endNow).runScoped),
        );
        return (result === undefined).assert(isTrue);
      }),
    );
  });

  suite("Complete close execution in finishSubexecutorWithCloseEffect", () => {
    test.io(
      "runs later child close even when earlier upstream close dies",
      Do((Δ) => {
        const childClosed = Δ(Ref.make(false));
        const ch          = Channel.writeNow(1)
          .ensuring(IO.halt("upstream-close-defect"))
          .concatMap(() => Channel.failNow("child-err").ensuring(childClosed.set(true)));

        const exit   = Δ(ch.runDrain.result);
        const closed = Δ(childClosed.get);
        return (
          closed.assert(isTrue) &&
          (exit.isFailure() && exit.cause.defects.toArray.includes("upstream-close-defect")).assert(isTrue)
        );
      }),
    );
  });

  suite("Stack-safe popNextFinalizers", () => {
    test.io(
      "handles 10,000 nested ensuring layers without stack overflow",
      Do((Δ) => {
        const countRef = Δ(Ref.make(0));
        const inc      = countRef.update((n) => n + 1);
        let ch: Channel<never, unknown, unknown, unknown, never, never, void> = Channel.unit;
        for (let i = 0; i < 10_000; i++) {
          ch = ch.ensuring(inc);
        }
        // Wrap in flatMap so popNextFinalizers runs against a non-empty ContinuationK stack
        Δ(ch.flatMap(() => Channel.unit).runDrain);
        const count = Δ(countRef.get);
        return count.assert(strictEqualTo(10_000));
      }),
    );
  });

  suite("Empty-finalizer fast path", () => {
    test.io(
      "ChannelExecutor.close returns null when no finalizers exist",
      IO.succeed(() => {
        const exec = new ChannelExecutor(() => Channel.succeedNow(42), null, identity);
        exec.run();
        const closeEffect = exec.close(Exit.unit);
        return (closeEffect === null).assert(isTrue);
      }),
    );
  });

  suite("SingleProducerAsyncInput", () => {
    test.io(
      "awaitRead blocks while empty and unblocks when a consumer reads",
      Do((Δ) => {
        const input     = Δ(makeSingleProducerAsyncInput<string, number, string>());
        const unblocked = Δ(Ref.make(false));
        const waiter    = Δ((input.awaitRead > unblocked.set(true)).fork);
        Δ(IO.yieldNow);
        const before    = Δ(unblocked.get);
        const takeFiber = Δ(input.take.fork);
        Δ(waiter.join);
        const after = Δ(unblocked.get);
        Δ(input.done("end"));
        Δ(takeFiber.join);
        return before.assert(isFalse) && after.assert(isTrue);
      }),
    );

    test.io(
      "emit called before takeWith blocks and delivers element without dropping it",
      Do((Δ) => {
        const input   = Δ(makeSingleProducerAsyncInput<string, number, string>());
        const emitted = Δ(Ref.make(false));
        const prod    = Δ((input.emit(42) > emitted.set(true)).fork);
        Δ(IO.yieldNow);
        const before = Δ(emitted.get);
        const value  = Δ(
          input.takeWith(
            () => "error",
            (n) => `elem:${n}`,
            () => "done",
          ),
        );
        Δ(prod.join);
        const after = Δ(emitted.get);
        return before.assert(isFalse) && after.assert(isTrue) && value.assert(strictEqualTo("elem:42"));
      }),
    );

    test.io(
      "done called while empty completes immediately and is observed by subsequent takeWith",
      Do((Δ) => {
        const input = Δ(makeSingleProducerAsyncInput<string, number, string>());
        Δ(input.done("finished"));
        const value = Δ(
          input.takeWith(
            () => "error",
            () => "elem",
            (d) => `done:${d}`,
          ),
        );
        return value.assert(strictEqualTo("done:finished"));
      }),
    );

    test.io(
      "error called while empty completes immediately and is observed by subsequent takeWith",
      Do((Δ) => {
        const input = Δ(makeSingleProducerAsyncInput<string, number, string>());
        Δ(input.error(Cause.fail("boom")));
        const value = Δ(
          input.takeWith(
            (c) => (c.failures.toArray.includes("boom") ? "err:boom" : "err:other"),
            () => "elem",
            () => "done",
          ),
        );
        return value.assert(strictEqualTo("err:boom"));
      }),
    );

    test.io(
      "done called while empty wakes a waiting awaitRead fiber",
      Do((Δ) => {
        const input  = Δ(makeSingleProducerAsyncInput<string, number, string>());
        const waiter = Δ(input.awaitRead.fork);
        Δ(IO.yieldNow);
        Δ(input.done("finished"));
        Δ(waiter.join);
        const value = Δ(
          input.takeWith(
            () => "error",
            () => "elem",
            (d) => `done:${d}`,
          ),
        );
        return value.assert(strictEqualTo("done:finished"));
      }),
    );

    test.io(
      "error called while empty wakes a waiting emit fiber",
      Do((Δ) => {
        const input  = Δ(makeSingleProducerAsyncInput<string, number, string>());
        const waiter = Δ(input.emit(1).result.fork);
        Δ(IO.yieldNow);
        Δ(input.error(Cause.fail("boom")));
        const emitExit = Δ(waiter.join);
        const value    = Δ(
          input.takeWith(
            (c) => (c.failures.toArray.includes("boom") ? "err:boom" : "err:other"),
            () => "elem",
            () => "done",
          ),
        );
        return emitExit.assert(isInterrupted) && value.assert(strictEqualTo("err:boom"));
      }),
    );

    test.io(
      "works end-to-end with embedInput when unpiped (input is null)",
      Do((Δ) => {
        const input         = Δ(makeSingleProducerAsyncInput<string, number, string>());
        const prod          = Δ((input.emit(1) > input.emit(2) > input.done("ok")).fork);
        const [elems, done] = Δ(
          (
            Channel.fromInput(input).embedInput(input) as Channel<
              never,
              unknown,
              unknown,
              unknown,
              string,
              number,
              string
            >
          ).runCollect,
        );
        Δ(prod.join);
        return elems.toArray.assert(deepEqualTo([1, 2])) && done.assert(strictEqualTo("ok"));
      }),
    );

    test.io(
      "works end-to-end with embedInput when piped from upstream",
      Do((Δ) => {
        const input         = Δ(makeSingleProducerAsyncInput<string, number, string>());
        const upstream      = Channel.writeAll([10, 20, 30]).as("done");
        const [elems, done] = Δ(upstream.pipeTo(Channel.fromInput(input).embedInput(input)).runCollect);
        return elems.toArray.assert(deepEqualTo([10, 20, 30])) && done.assert(strictEqualTo("done"));
      }),
    );
  });
});

suite("Channel", () => {
  test.io(
    "Channel.succeed",
    Do((Δ) => {
      const [conc, z] = Δ(Channel.succeedNow(1).runCollect);
      return conc.toArray.assert(deepEqualTo([])) && z.assert(strictEqualTo(1));
    }),
  );

  test.io(
    "Channel.fail",
    Do((Δ) => {
      const exit = Δ(Channel.failNow("Uh oh!").runCollect.result);
      return exit.assert(fails(strictEqualTo("Uh oh!")));
    }),
  );

  suite("Channel.fromIO", () => {
    test.io(
      "IO.unit produces unit",
      Do((Δ) => {
        const res = Δ(Channel.fromIO(IO.unit).run);
        return res.assert(isUnit);
      }),
    );

    test.io(
      "IO.unit loops are interruptible",
      Do((Δ) => {
        const fiber = Δ(Channel.fromIO(IO.unit).repeated.runDrain.fork);
        Δ(fiber.interrupt);
        return (undefined as void).assert(completes);
      }),
    );

    test.io(
      "IO.unit flatMap",
      Do((Δ) => {
        const channel = Channel.fromIO(IO.unit) > Channel.writeNow(1);
        const [elems] = Δ(channel.runCollect);
        return elems.toArray.assert(deepEqualTo([1]));
      }),
    );
  });

  test.io(
    "Channel.map",
    Do((Δ) => {
      const [conc, z] = Δ(Channel.succeedNow(1).map((n) => n + 1).runCollect);
      return conc.toArray.assert(deepEqualTo([])) && z.assert(strictEqualTo(2));
    }),
  );

  suite("Channel.writeChunk", () => {
    test.io(
      "writes the elements in order, then ends with Unit",
      IO.foreach([0, 1, 2, 5], (size) =>
        Channel.writeChunk(Conc.from(Array.from({ length: size }, (_, i) => i + 1))).runCollect.map(
          ([conc, done]) => [conc.toArray, done] as const,
        ),
      ).map((results) =>
        results.toArray.assert(
          deepEqualTo([0, 1, 2, 5].map((size) => [Array.from({ length: size }, (_, i) => i + 1), undefined] as const)),
        ),
      ),
    );

    test.io(
      "continues with what follows once every element is written",
      IO.foreach([0, 1, 3], (size) =>
        (
          Channel.writeChunk(Conc.from(Array.from({ length: size }, (_, i) => i + 1))) >
          Channel.writeNow(0) >
          Channel.succeedNow("done")
        ).runCollect.map(([conc, done]) => [conc.toArray, done] as const),
      ).map((results) =>
        results.toArray.assert(
          deepEqualTo(
            [0, 1, 3].map((size) => [[...Array.from({ length: size }, (_, i) => i + 1), 0], "done"] as const),
          ),
        ),
      ),
    );

    test.io(
      "writes the same elements each time it runs",
      Do((Δ) => {
        const channel                   = Channel.writeChunk(Conc(1, 2, 3));
        const [firstElems, firstDone]   = Δ(channel.runCollect);
        const [secondElems, secondDone] = Δ(channel.runCollect);
        return (
          firstElems.toArray.assert(deepEqualTo([1, 2, 3])) &&
          secondElems.toArray.assert(deepEqualTo([1, 2, 3])) &&
          firstDone.assert(isUnit) &&
          secondDone.assert(isUnit)
        );
      }),
    );

    test.io(
      "writes null elements",
      Do((Δ) => {
        const [conc] = Δ(Channel.writeChunk(Conc<string | null>(null, "a", null)).runCollect);
        return conc.toArray.assert(deepEqualTo([null, "a", null]));
      }),
    );
  });

  suite("Channel#flatMap", () => {
    test.io(
      "simple",
      Do((Δ) => {
        const conduit = Channel.succeedNow(1).flatMap((x) =>
          Channel.succeedNow(x * 2).flatMap((y) => Channel.succeedNow(x + y).map((z) => x + y + z)),
        );
        const [conc, z] = Δ(conduit.runCollect);
        return conc.toArray.assert(deepEqualTo([])) && z.assert(strictEqualTo(6));
      }),
    );

    test.io(
      "flatMap structure confusion",
      Do((Δ) => {
        const exit = Δ(
          (
            Channel.writeNow(Conc(1, 2)).concatMap((chunk) => Channel.writeAll(chunk.toArray)) >
            Channel.failNow("hello")
          ).runDrain.result,
        );
        return exit.assert(fails(strictEqualTo("hello")));
      }),
    );
  });

  suite("Channel#catchAll", () => {
    test.io(
      "catchAll structure confusion",
      Do((Δ) => {
        const exit = Δ(
          Channel.writeNow(8)
            .catchAll(() => Channel.writeNow(0).concatMap(() => Channel.failNow("err0")))
            .concatMap(() => Channel.failNow("err1")).runCollect.result,
        );
        return exit.assert(fails(strictEqualTo("err1")));
      }),
    );
  });

  suite("Channel#ensuring", () => {
    test.io(
      "a finalizer that dies fails the channel, which stops",
      Do((Δ) => {
        const boom = new Error("boom");
        const exit = Δ((Channel.writeNow(1).ensuring(IO.halt(boom)) > Channel.writeNow(2)).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "a finalizer that dies fails the channel read through mapOut",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = Channel.writeNow(1).ensuring(IO.halt(boom)) > Channel.writeNow(2);
        const exit     = Δ(upstream.pipeTo(Channel.id<never, number, unknown>().mapOut((n) => n + 1)).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "the other finalizers run after a finalizer that dies, which runs once",
      Do((Δ) => {
        const boom      = new Error("boom");
        const dyingRuns = Δ(Ref.make(0));
        const outerRan  = Δ(Ref.make(false));
        const exit      = Δ(
          (Channel.writeNow(1).ensuring(dyingRuns.update((n) => n + 1) > IO.halt(boom)) > Channel.writeNow(2)).ensuring(
            outerRan.set(true),
          ).runCollect.result,
        );
        const runs = Δ(dyingRuns.get);
        const ran  = Δ(outerRan.get);
        return (
          (
            exit.isFailure() &&
            exit.cause.defects.toArray.length === 1 &&
            exit.cause.defects.toArray[0] === boom
          ).assert(isTrue) &&
          runs.assert(strictEqualTo(1)) &&
          ran.assert(isTrue)
        );
      }),
    );

    test.io(
      "a finalizer that dies fails the channel read through concatMap",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = Channel.writeNow(1).ensuring(IO.halt(boom)) > Channel.writeNow(2);
        const exit     = Δ(upstream.concatMap((n) => Channel.writeNow(n)).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "a reader that recovers and reads again gets the failure of the finalizer again",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = Channel.writeNow(1).ensuring(IO.halt(boom)) > Channel.writeNow(2);
        const reader   = Channel.id<any, number, any>();
        const exit     = Δ(upstream.pipeTo(reader.catchAllCause(() => reader)).runCollect.result);
        return (
          exit.isFailure() &&
          exit.cause.defects.toArray.length === 1 &&
          exit.cause.defects.toArray[0] === boom
        ).assert(isTrue);
      }),
    );

    test.io(
      "a failure and a finalizer that dies are both in the cause",
      Do((Δ) => {
        const boom = new Error("boom");
        const exit = Δ((Channel.failNow("typed").ensuring(IO.halt(boom)) > Channel.writeNow(2)).runCollect.result);
        return (
          exit.isFailure() &&
          exit.cause.failures.toArray.length === 1 &&
          exit.cause.failures.toArray[0] === "typed" &&
          exit.cause.defects.toArray.length === 1 &&
          exit.cause.defects.toArray[0] === boom
        ).assert(isTrue);
      }),
    );

    test.io(
      "flatMap with a function that throws fails the channel, which runs its effect once",
      Do((Δ) => {
        const boom = new Error("boom");
        const fail = (): Channel<never, unknown, unknown, unknown, never, number, unknown> => {
          throw boom;
        };
        const runs  = Δ(Ref.make(0));
        const exit  = Δ(Channel.fromIO(runs.update((n) => n + 1)).flatMap(() => fail()).runCollect.result);
        const count = Δ(runs.get);
        return (
          (
            exit.isFailure() &&
            exit.cause.defects.toArray.length === 1 &&
            exit.cause.defects.toArray[0] === boom
          ).assert(isTrue) && count.assert(strictEqualTo(1))
        );
      }),
    );

    test.io(
      "catchAllCause recovers from a function that throws in flatMap",
      Do((Δ) => {
        const boom = new Error("boom");
        const fail = (): Channel<never, unknown, unknown, unknown, never, number, unknown> => {
          throw boom;
        };
        const channel  = Channel.fromIO(IO.succeedNow(1)).flatMap(() => fail());
        const [result] = Δ(channel.catchAllCause(() => Channel.writeNow(3)).runCollect);
        return result.toArray.assert(deepEqualTo([3]));
      }),
    );

    test.io(
      "acquireReleaseOutWith whose acquire throws fails the channel",
      Do((Δ) => {
        const boom    = new Error("boom");
        const acquire = IO.defer<never, never, number>(() => {
          throw boom;
        });
        const exit = Δ(Channel.acquireReleaseOutWith(acquire, () => IO.unit).runCollect.result);
        return (
          exit.isFailure() &&
          exit.cause.defects.toArray.length === 1 &&
          exit.cause.defects.toArray[0] === boom
        ).assert(isTrue);
      }),
    );

    test.io(
      "catchAllCause recovers from acquireReleaseOutWith whose acquire throws",
      Do((Δ) => {
        const boom    = new Error("boom");
        const acquire = IO.defer<never, never, number>(() => {
          throw boom;
        });
        const channel  = Channel.acquireReleaseOutWith(acquire, () => IO.unit);
        const [result] = Δ(channel.catchAllCause(() => Channel.writeNow(3)).runCollect);
        return result.toArray.assert(deepEqualTo([3]));
      }),
    );

    test.io(
      "a reader whose failure handler throws doesn't hang mapOutConcurrentIO",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = Channel.writeNow(1).ensuring(IO.halt(new Error("finalizer"))) > Channel.writeNow(2);
        const reader: Channel<never, any, number, any, never, number, void> = Channel.readWithCause(
          (i: number) => Channel.writeNow(i) > reader,
          () => {
            throw boom;
          },
          () => Channel.unit,
        );
        const parallel = Channel.id<never, number, any>().mapOutConcurrentIO(2, (n) => IO.succeedNow(n));
        const exit     = Δ(upstream.pipeTo(reader).pipeTo(parallel).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "a reader whose handlers all throw doesn't hang mapOutConcurrentIO",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = Channel.fromIO(IO.unit) > Channel.writeNow(1);
        const reader: Channel<never, any, number, any, never, number, void> = Channel.readWithCause(
          () => {
            throw new Error("element");
          },
          () => {
            throw boom;
          },
          () => Channel.unit,
        );
        const parallel = Channel.id<never, number, any>().mapOutConcurrentIO(2, (n) => IO.succeedNow(n));
        const exit     = Δ(upstream.pipeTo(reader).pipeTo(parallel).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "a nested concatMap stops at the first child whose finalizer dies",
      Do((Δ) => {
        const effect   = Channel.fromIO(IO.unit);
        const upstream = Channel.writeNow(1) > effect > Channel.writeNow(2) > effect > Channel.writeNow(3);
        const closed   = Δ(Ref.make<ReadonlyArray<number>>([]));
        Δ(
          upstream
            .concatMap((n) => effect.ensuring(closed.update((arr) => [...arr, n]) > IO.halt(new Error("boom"))))
            .concatMap((n) => Channel.writeNow(n)).runCollect.result,
        );
        const result = Δ(closed.get);
        return result.assert(deepEqualTo([1]));
      }),
    );

    test.io(
      "the environment is restored after a function given to ensuringWith throws",
      Do((Δ) => {
        const IntTag = Tag<number>();
        const inner  = Channel.fromIO(IO.service(IntTag))
          .ensuringWith(() => {
            throw new Error("boom");
          })
          .provideEnvironment(Environment.empty.add(100, IntTag));
        const result = Δ(
          inner
            .catchAllCause(() => Channel.fromIO(IO.service(IntTag)))
            .run.provideEnvironment(Environment.empty.add(1, IntTag)),
        );
        return result.assert(strictEqualTo(1));
      }),
    );

    test.io(
      "prompt closure between continuations",
      Do((Δ) => {
        const events = Δ(Ref.make<ReadonlyArray<string>>([]));
        const record = (label: string) => events.update((arr) => [...arr, label]);
        Δ(
          (
            Channel.fromIO(record("Acquire1")).ensuring(record("Release11")).ensuring(record("Release12")) >
            Channel.fromIO(record("Acquire2")).ensuring(record("Release2"))
          ).runDrain,
        );
        const result = Δ(events.get);
        return result.assert(deepEqualTo(["Acquire1", "Release11", "Release12", "Acquire2", "Release2"]));
      }),
    );

    test.io(
      "last finalizers are deferred to the Scope",
      Do((Δ) => {
        const events  = Δ(Ref.make<ReadonlyArray<string>>([]));
        const event   = (label: string) => events.update((arr) => [...arr, label]);
        const channel = (
          Channel.fromIO(event("Acquire1")).ensuring(event("Release11")).ensuring(event("Release12")) >
          Channel.fromIO(event("Acquire2")).ensuring(event("Release2"))
        ).ensuring(event("ReleaseOuter"));

        const eventsInScope    = Δ(IO.scoped(channel.toPull.flatMap((pull) => pull.result > events.get)));
        const eventsAfterScope = Δ(events.get);
        return (
          eventsInScope.assert(deepEqualTo(["Acquire1", "Release11", "Release12", "Acquire2"])) &&
          eventsAfterScope.assert(
            deepEqualTo(["Acquire1", "Release11", "Release12", "Acquire2", "Release2", "ReleaseOuter"]),
          )
        );
      }),
    );

    test.io(
      "mixture of concatMap and ensuring",
      Do((Δ) => {
        const events = Δ(Ref.make<ReadonlyArray<string>>([]));
        const record = (s: string) => events.update((arr) => [...arr, s]);

        const conduit = Channel.writeAll([1, 2, 3])
          .ensuring(record("Inner"))
          .concatMap((i) => Channel.writeNow({ first: i }).ensuring(record("First write")))
          .ensuring(record("First concatMap"))
          .concatMap((j) => Channel.writeNow({ second: j }).ensuring(record("Second write")))
          .ensuring(record("Second concatMap"));

        const [elements] = Δ(conduit.runCollect);
        const recorded   = Δ(events.get);
        return (
          recorded.assert(
            deepEqualTo([
              "Second write",
              "First write",
              "Second write",
              "First write",
              "Second write",
              "First write",
              "Inner",
              "First concatMap",
              "Second concatMap",
            ]),
          ) &&
          elements.toArray.assert(
            deepEqualTo([{ second: { first: 1 } }, { second: { first: 2 } }, { second: { first: 3 } }]),
          )
        );
      }),
    );

    test.io(
      "finalizer ordering 2",
      Do((Δ) => {
        const effects = Δ(Ref.make<ReadonlyArray<string>>([]));
        const push    = (s: string) => effects.update((arr) => [...arr, s]);
        Δ(
          Channel.writeAll([1, 2])
            .mapOutIO((n) => push(`pulled ${n}`).as(n))
            .concatMap((n) => Channel.writeNow(n).ensuring(push(`close ${n}`))).runDrain,
        );
        const result = Δ(effects.get);
        return result.assert(deepEqualTo(["pulled 1", "close 1", "pulled 2", "close 2"]));
      }),
    );

    test.io(
      "ensuring(IO.unit) does nothing",
      Do((Δ) => {
        const res = Δ(Channel.unit.ensuring(IO.unit).run);
        return res.assert(completes);
      }),
    );

    test.io(
      "ensuring(IO.unit) mixed with real finalizers",
      Do((Δ) => {
        const ref = Δ(Ref.make(0));
        Δ(
          Channel.unit
            .ensuring(ref.update((n) => n + 1))
            .ensuring(IO.unit)
            .ensuring(ref.update((n) => n + 1)).runDrain,
        );
        const count = Δ(ref.get);
        return count.assert(strictEqualTo(2));
      }),
    );

    test.io(
      "mixed unit and non-unit finalizers run correctly on interruption",
      Do((Δ) => {
        const ref     = Δ(Ref.make<ReadonlyArray<string>>([]));
        const started = Δ(Future.make<never, void>());
        const channel = Channel.fromIO(started.succeed(undefined) > IO.never)
          .ensuring(ref.update((arr) => [...arr, "A"]))
          .ensuring(IO.unit)
          .ensuring(ref.update((arr) => [...arr, "B"]))
          .ensuring(IO.unit);
        const fiber = Δ(channel.runDrain.interruptible.forkDaemon.uninterruptible);
        Δ(started.await);
        Δ(fiber.interrupt);
        const res = Δ(ref.get);
        return (res.length === 2 && res.includes("A") && res.includes("B")).assert(isTrue);
      }),
    );
  });

  suite("Channel#mapOut", () => {
    test.io(
      "simple",
      Do((Δ) => {
        const [conc, z] = Δ(Channel.writeAll([1, 2, 3]).mapOut((n) => n + 1).runCollect);
        return conc.toArray.assert(deepEqualTo([2, 3, 4])) && z.assert(isUnit);
      }),
    );

    test.io(
      "mixed with flatMap",
      Do((Δ) => {
        const [result] = Δ(
          Channel.writeNow(1)
            .mapOut((n) => n.toString())
            .flatMap(() => Channel.writeNow("x")).runCollect,
        );
        return result.toArray.assert(deepEqualTo(["1", "x"]));
      }),
    );
  });

  suite("Channel#mapOutConcurrentIO", () => {
    test.io(
      "mapOutConcurrentIO in uninterruptible region",
      Do((Δ) => {
        Δ(Channel.unit.mapOutConcurrentIO(4, () => IO.unit).runDrain.uninterruptible);
        return (undefined as void).assert(completes);
      }),
    );

    test.io(
      "mergeAllWith in uninterruptible region",
      Do((Δ) => {
        const channels: Channel<
          never,
          unknown,
          unknown,
          unknown,
          never,
          Channel<never, unknown, unknown, unknown, never, never, void>,
          void
        > = Channel.unit;
        Δ(channels.mergeAllWith(4, (l) => l, 16, "BufferSliding").runDrain.uninterruptible);
        return (undefined as void).assert(completes);
      }),
    );

    test.io(
      "mergeAllWith combines a null inner done value like any other",
      Do((Δ) => {
        const channels = Channel.writeAll([
          Channel.writeNow(1).as(null as string | null),
          Channel.writeNow(2).as("b" as string | null),
        ]).as("outer" as string | null);
        const [elems, done] = Δ(channels.mergeAllWith(1, (l, r) => `${l}+${r}`).runCollect);
        return elems.toArray.assert(deepEqualTo([1, 2])) && (done === "null+b+outer").assert(isTrue);
      }),
    );

    test.io(
      "mergeAllWith succeeds with the outer done value when no inner channel runs",
      Do((Δ) => {
        const channels      = Channel.unit.as("outer").mapOut((_: never) => Channel.writeNow(1).as("inner"));
        const [elems, done] = Δ(channels.mergeAllWith(1, (l, r) => `${l}+${r}`).runCollect);
        return elems.toArray.assert(deepEqualTo([])) && done.assert(strictEqualTo("outer"));
      }),
    );
  });

  suite("Channel.concatMap", () => {
    test.io(
      "plain",
      Do((Δ) => {
        const [conc] = Δ(Channel.writeAll([1, 2, 3]).concatMap((i) => Channel.writeAll([i, i])).runCollect);
        return conc.toArray.assert(deepEqualTo([1, 1, 2, 2, 3, 3]));
      }),
    );

    test.io(
      "complex",
      Do((Δ) => {
        const conduit = Channel.writeAll([1, 2])
          .concatMap((i) => Channel.writeAll([i, i]))
          .mapOut((a) => ({ first: a }))
          .concatMap((i) => Channel.writeAll([i, i]))
          .mapOut((a) => ({ second: a }));

        const expected = [
          { second: { first: 1 } },
          { second: { first: 1 } },
          { second: { first: 1 } },
          { second: { first: 1 } },
          { second: { first: 2 } },
          { second: { first: 2 } },
          { second: { first: 2 } },
          { second: { first: 2 } },
        ];
        const [conc] = Δ(conduit.runCollect);
        return conc.toArray.assert(deepEqualTo(expected));
      }),
    );

    test.io(
      "read from inner conduit",
      Do((Δ) => {
        const source  = Channel.writeAll([1, 2, 3, 4]);
        const reader  = Channel.read<number>().flatMap((n) => Channel.writeNow(n));
        const readers = Channel.writeAll([undefined, undefined]).concatMap(() => reader > reader);
        const [conc]  = Δ(source.pipeTo(readers).runCollect);
        return conc.toArray.assert(deepEqualTo([1, 2, 3, 4]));
      }),
    );

    test.io(
      "downstream failure",
      Do((Δ) => {
        const exit = Δ(Channel.writeNow(0).concatMap(() => Channel.failNow("error")).runCollect.result);
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );

    test.io(
      "upstream acquireReleaseOut + downstream failure",
      Do((Δ) => {
        const events = Δ(Ref.make<ReadonlyArray<string>>([]));
        const exit   = Δ(
          Channel.acquireReleaseOutWith(
            events.update((arr) => [...arr, "Acquired"]),
            () => events.update((arr) => [...arr, "Released"]),
          ).concatMap(() => Channel.failNow("error")).runDrain.result,
        );
        const recorded = Δ(events.get);
        return exit.assert(fails(strictEqualTo("error"))) && recorded.assert(deepEqualTo(["Acquired", "Released"]));
      }),
    );

    test.io(
      "multiple concatMaps with failure in first",
      Do((Δ) => {
        const exit = Δ(
          Channel.writeNow(undefined)
            .concatMap(() => Channel.writeNow(Channel.failNow("error")))
            .concatMap((e) => e).runCollect.result,
        );
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );

    test.io(
      "concatMap with failure then flatMap",
      Do((Δ) => {
        const exit = Δ(
          Channel.writeNow(undefined)
            .concatMap(() => Channel.failNow("error"))
            .flatMap(() => Channel.writeNow(undefined)).runCollect.result,
        );
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );

    test.io(
      "multiple concatMaps with failure in first and catchAll in second",
      Do((Δ) => {
        const exit = Δ(
          Channel.writeNow(undefined)
            .concatMap(() => Channel.writeNow(Channel.failNow("error")))
            .concatMap((e) => e.catchAllCause(() => Channel.failNow("error2"))).runCollect.result,
        );
        return exit.assert(fails(strictEqualTo("error2")));
      }),
    );

    test.io(
      "done value combination",
      Do((Δ) => {
        const [elems, done] = Δ(
          Channel.writeAll([1, 2, 3])
            .as(["Outer-0"] as ReadonlyArray<string>)
            .concatMapWith(
              (i) => Channel.writeNow(i).as([`Inner-${i}`] as ReadonlyArray<string>),
              (a, b) => [...a, ...b],
              (a, b) => [a, b] as const,
            ).runCollect,
        );
        return (
          elems.toArray.assert(deepEqualTo([1, 2, 3])) &&
          done.assert(deepEqualTo([["Inner-1", "Inner-2", "Inner-3"], ["Outer-0"]] as const))
        );
      }),
    );

    test.io(
      "combines a null inner done value like any other",
      Do((Δ) => {
        const [elems, done] = Δ(
          Channel.writeAll([1, 2, 3])
            .as("outer" as string | null)
            .concatMapWith(
              (i) => Channel.writeNow(i).as((i === 1 ? null : `inner-${i}`) as string | null),
              (l, r) => `${l}+${r}`,
              (l, r) => `${l}/${r}`,
            ).runCollect,
        );
        return elems.toArray.assert(deepEqualTo([1, 2, 3])) && done.assert(strictEqualTo("null+inner-2+inner-3/outer"));
      }),
    );

    test.io(
      "passes null as the inner done value when no inner channel runs",
      Do((Δ) => {
        const [elems, done] = Δ(
          Channel.unit.as("outer" as string | null).concatMapWith(
            (i: number) => Channel.writeNow(i).as(`inner-${i}` as string | null),
            (l, r) => `${l}+${r}`,
            (l, r) => `${l}/${r}`,
          ).runCollect,
        );
        return elems.toArray.assert(deepEqualTo([])) && done.assert(strictEqualTo("null/outer"));
      }),
    );
  });

  suite("Channel#scoped", () => {
    test.io(
      "failure",
      Do((Δ) => {
        const exit = Δ(Channel.scoped(IO.failNow("error")).runCollect.result);
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );
  });

  suite("Channel#mergeWith", () => {
    test.io(
      "simple merge",
      Do((Δ) => {
        const conduit = Channel.writeAll([1, 2, 3]).mergeWith(
          Channel.writeAll([4, 5, 6]),
          () => MergeDecision.AwaitConst(IO.unit),
          () => MergeDecision.AwaitConst(IO.unit),
        );
        const [conc] = Δ(conduit.runCollect);
        return new Set(conc.toArray).assert(deepEqualTo(new Set([1, 2, 3, 4, 5, 6])));
      }),
    );

    test.io(
      "merge with different types",
      Do((Δ) => {
        const left   = Channel.writeNow(1) > Channel.fromIO(IO.succeedNow("Whatever"));
        const right  = Channel.writeNow(2) > Channel.fromIO(IO.succeedNow(true));
        const merged = left.mergeWith(
          right,
          (ex) => MergeDecision.Await((ex2) => IO.fromExitNow(ex.zip(ex2))),
          (ex2) => MergeDecision.Await((ex) => IO.fromExitNow(ex.zip(ex2))),
        );
        const [conc, result] = Δ(merged.runCollect);
        return (
          new Set(conc.toArray).assert(deepEqualTo(new Set([1, 2]))) &&
          result.assert(deepEqualTo(["Whatever", true] as const))
        );
      }),
    );

    test.io(
      "handles polymorphic failures",
      Do((Δ) => {
        const left         = Channel.writeNow(1) > Channel.failNow("Boom").as(true);
        const right        = Channel.writeNow(2) > Channel.failNow(true).as(true);
        const combineExits = (
          ex1: Exit<string, boolean>,
          ex2: Exit<boolean, boolean>,
        ): IO<never, readonly [string, boolean], readonly [boolean, boolean]> =>
          ex1.match(
            (c1) =>
              ex2.match(
                (c2) => {
                  const f1 = c1.failureMaybe;
                  const f2 = c2.failureMaybe;
                  if (f1.isJust() && f2.isJust()) {
                    return IO.failNow([f1.value, f2.value] as const);
                  }
                  return IO.failCauseNow(Cause.parallel(c1, c2) as Cause<readonly [string, boolean]>);
                },
                () => IO.failCauseNow(c1 as unknown as Cause<readonly [string, boolean]>),
              ),
            (v1) =>
              ex2.match(
                (c2) => IO.failCauseNow(c2 as unknown as Cause<readonly [string, boolean]>),
                (v2) => IO.succeedNow([v1, v2] as const),
              ),
          );
        const merged = left.mergeWith(
          right,
          (ex) => MergeDecision.Await((ex2) => combineExits(ex, ex2)),
          (ex2) => MergeDecision.Await((ex) => combineExits(ex, ex2)),
        );
        const exit = Δ(merged.runDrain.result);
        return exit.assert(fails(deepEqualTo(["Boom", true] as const)));
      }),
    );

    test.io(
      "interrupts losing side",
      Do((Δ) => {
        const latch       = Δ(Future.make<never, void>());
        const interrupted = Δ(Ref.make(false));
        const left        = Channel.writeNow(1) >
          Channel.fromIO((latch.succeed(undefined) > IO.never).onInterrupt(() => interrupted.set(true)));
        const right  = Channel.writeNow(2) > Channel.fromIO(latch.await);
        const merged = left.mergeWith(
          right,
          (ex) => MergeDecision.Done(IO.fromExitNow(ex).as(false)),
          () => MergeDecision.Done(interrupted.get),
        );
        const res = Δ(merged.runDrain);
        return res.assert(isTrue);
      }),
    );
  });

  suite("Channel#mergeAll", () => {
    test.io(
      "simple merge all",
      Do((Δ) => {
        const conduit = Channel.writeAll([1, 2, 3]).pipeTo(
          Channel.writeAll([
            Channel.read<number>().flatMap((n) => Channel.writeNow(n)),
            Channel.read<number>()
              .map((n) => n * 2)
              .flatMap((n) => Channel.writeNow(n)),
            Channel.read<number>()
              .map((n) => n * 3)
              .flatMap((n) => Channel.writeNow(n)),
          ]).mergeAll(16),
        );
        const [conc] = Δ(conduit.runCollect);
        const s      = [...conc.toArray].sort((a, b) => a - b);
        const valid  = [
          [1, 4, 9],
          [1, 6],
          [2, 3, 6],
          [2, 9],
          [3, 4],
        ];
        const unique = Array.from(new Set(s));
        return valid.some((v) => v.length === unique.length && v.every((x, i) => x === unique[i])).assert(isTrue);
      }),
    );
  });

  suite("Channel#interruptWhen", () => {
    suite("interruptWhen(Future)", () => {
      test.io(
        "interrupts the current element",
        Do((Δ) => {
          const interrupted = Δ(Ref.make(false));
          const latch       = Δ(Future.make<never, void>());
          const halt        = Δ(Future.make<never, void>());
          const started     = Δ(Future.make<never, void>());
          const fiber       = Δ(
            Channel.fromIO(
              (started.succeed(undefined) > latch.await).onInterrupt(() => interrupted.set(true)),
            ).interruptWhen(halt).runDrain.fork,
          );
          Δ(started.await > halt.succeed(undefined));
          Δ(fiber.await);
          const result = Δ(interrupted.get);
          return result.assert(isTrue);
        }),
      );

      test.io(
        "propagates errors",
        Do((Δ) => {
          const halt = Δ(Future.make<string, never>());
          Δ(halt.fail("Fail"));
          const result = Δ((Channel.writeNow(1) > Channel.fromIO(IO.never)).interruptWhen(halt.await).runDrain.either);
          return result.assert(isLeft(strictEqualTo("Fail")));
        }),
      );
    });

    suite("interruptWhen(IO)", () => {
      test.io(
        "interrupts the current element",
        Do((Δ) => {
          const interrupted = Δ(Ref.make(false));
          const latch       = Δ(Future.make<never, void>());
          const halt        = Δ(Future.make<never, void>());
          const started     = Δ(Future.make<never, void>());
          const fiber       = Δ(
            Channel.fromIO(
              (started.succeed(undefined) > latch.await).onInterrupt(() => interrupted.set(true)),
            ).interruptWhen(halt.await).runDrain.fork,
          );
          Δ(started.await > halt.succeed(undefined));
          Δ(fiber.await);
          const result = Δ(interrupted.get);
          return result.assert(isTrue);
        }),
      );

      test.io(
        "propagates errors",
        Do((Δ) => {
          const halt = Δ(Future.make<string, never>());
          Δ(halt.fail("Fail"));
          const result = Δ(Channel.fromIO(IO.never).interruptWhen(halt.await).runDrain.either);
          return result.assert(isLeft(strictEqualTo("Fail")));
        }),
      );
    });
  });

  test.io(
    "pure streams can be interrupted",
    Do((Δ) => {
      const latch = Δ(Future.make<never, void>());
      const fiber = Δ(
        IO.uninterruptibleMask(
          (restore) =>
            latch.succeed(undefined) > restore(Stream.repeatValue("1").runDrain.provideEnvironment(Environment.empty)),
        ).fork,
      );
      Δ(latch.await);
      Δ(fiber.interrupt);
      return (undefined as void).assert(completes);
    }),
  );

  suite("reads", () => {
    test.io(
      "simple reads",
      Do((Δ) => {
        const left  = Channel.writeAll([1, 2, 3]);
        const right = Channel.read<number>()
          .catchAll(() => Channel.succeedNow(4))
          .flatMap((i) => Channel.writeNow({ value: i }));
        const conduit   = left.pipeTo(right > right > right > right);
        const [outputs] = Δ(conduit.runCollect);
        return outputs.toArray.assert(deepEqualTo([{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }]));
      }),
    );

    test.io(
      "pipeline",
      Do((Δ) => {
        const effect = Channel.fromIO(Ref.make<ReadonlyArray<number>>([])).flatMap((ref) => {
          const inner: Channel<never, any, number, any, never, number, void> = Channel.readWith(
            (i: number) => Channel.fromIO(() => ref.update((arr) => [i, ...arr])) > Channel.writeNow(i) > inner,
            () => Channel.unit,
            () => Channel.unit,
          );
          return inner > Channel.fromIO(() => ref.get);
        });
        const conduit = Channel.writeAll([1, 2])
          .pipeTo(mapper((i: number) => i))
          .pipeTo(
            mapper((i: number) => [i, i])
              .concatMap((is) => Channel.writeAll(is))
              .as(undefined),
          )
          .pipeTo(effect);
        const [outputs, result] = Δ(conduit.runCollect);
        return outputs.toArray.assert(deepEqualTo([1, 1, 2, 2])) && result.assert(deepEqualTo([2, 2, 1, 1]));
      }),
    );

    test.io(
      "another pipeline",
      Do((Δ) => {
        const sums        = Δ(Ref.make<ReadonlyArray<number>>([]));
        const intProducer = Channel.writeAll([1, 2, 3, 4, 5]);
        const readNInts   = (n: number): Channel<never, any, number, any, never, number, string> =>
          n > 0
            ? Channel.readWith(
                (i: number) => Channel.writeNow(i) > readNInts(n - 1),
                () => Channel.succeedNow("EOF"),
                () => Channel.succeedNow("EOF"),
              )
            : Channel.succeedNow("end");
        const sum = (acc: number): Channel<never, any, number, any, any, never, void> =>
          Channel.readWith(
            (i: number) => sum(acc + i),
            () => Channel.fromIO(() => sums.update((arr) => [...arr, acc])),
            () => Channel.fromIO(() => sums.update((arr) => [...arr, acc])),
          );
        const channel = intProducer.pipeTo(readNInts(2).pipeTo(sum(0)) > readNInts(2).pipeTo(sum(0)));
        Δ(channel.run);
        const result = Δ(sums.get);
        return result.assert(deepEqualTo([3, 7]));
      }),
    );

    test.io(
      "pipeline with failure",
      Do((Δ) => {
        const sut = Channel.failNow("Boom").pipeToOrFail(
          Channel.readWithCause(
            () => Channel.unit,
            (cause: Cause<never>) => Channel.failCauseNow(Cause.sequential(Cause.fail("kaboom"), cause)),
            () => Channel.unit,
          ),
        );
        const exit = Δ(sut.run.result);
        return (
          exit.isFailure().assert(isTrue) &&
          (exit.isFailure() ? (exit.cause as Cause<string>) : (Cause.empty() as Cause<string>)).assert(
            containsCause(Cause.fail("Boom")),
          )
        );
      }),
    );

    test.io(
      "resources",
      Do((Δ) => {
        const events = Δ(Ref.make<ReadonlyArray<string>>([]));
        const record = (s: string) => events.update((arr) => [...arr, s]);
        const left   = Channel.acquireReleaseOutWith(record("Acquire outer"), () => record("Release outer")).concatMap(
          () =>
            Channel.writeAll([1, 2, 3]).concatMap((i) =>
              Channel.acquireReleaseOutWith(record(`Acquire ${i}`).as(i), () => record(`Release ${i}`)),
            ),
        );
        const read  = Channel.read<number>().mapIO((i) => record(`Read ${i}`).asUnit);
        const right = (read > read).catchAll(() => Channel.unit);
        Δ(left.pipeTo(right).runDrain);
        const recorded = Δ(events.get);
        const expected = [
          "Acquire outer",
          "Acquire 1",
          "Read 1",
          "Release 1",
          "Acquire 2",
          "Read 2",
          "Release 2",
          "Release outer",
        ];
        return (
          recorded.length.assert(strictEqualTo(expected.length)) &&
          expected.every((e) => recorded.includes(e)).assert(isTrue)
        );
      }),
    );

    suite("concurrent reads", () => {
      test.io(
        "simple concurrent reads",
        Do((Δ) => {
          const capacity   = 128;
          const data       = Δ(IO.foreach(Array.from({ length: capacity }), () => Random.nextInt));
          const source     = Δ(Ref.make(List.from(data.toArray)));
          const dest       = Δ(Ref.make(List.empty<number>()));
          const twoWriters = refWriter(dest).mergeWith(
            refWriter(dest),
            () => MergeDecision.AwaitConst(IO.unit),
            () => MergeDecision.AwaitConst(IO.unit),
          );
          const result = Δ(
            refReader(source)
              .pipeTo(twoWriters)
              .mapIO(() => dest.get).run,
          );
          const dataSet = new Set(data.toArray);
          const resSet  = new Set(result.toArray);
          const missing = [...dataSet].filter((x) => !resSet.has(x));
          const surplus = [...resSet].filter((x) => !dataSet.has(x));
          return missing.assert(deepEqualTo([])) && surplus.assert(deepEqualTo([]));
        }),
      );

      test.io(
        "nested concurrent reads",
        Do((Δ) => {
          const capacity   = 128;
          const f          = (n: number) => n + 1;
          const data       = Δ(IO.foreach(Array.from({ length: capacity }), () => Random.nextInt));
          const source     = Δ(Ref.make(List.from(data.toArray)));
          const dest       = Δ(Ref.make(List.empty<number>()));
          const twoWriters = mapper(f)
            .pipeTo(refWriter(dest))
            .mergeWith(
              mapper(f).pipeTo(refWriter(dest)),
              () => MergeDecision.AwaitConst(IO.unit),
              () => MergeDecision.AwaitConst(IO.unit),
            );
          const result = Δ(
            refReader(source)
              .pipeTo(twoWriters)
              .mapIO(() => dest.get).run,
          );
          const expected = new Set(data.toArray.map(f));
          const resSet   = new Set(result.toArray);
          const missing  = [...expected].filter((x) => !resSet.has(x));
          const surplus  = [...resSet].filter((x) => !expected.has(x));
          return missing.assert(deepEqualTo([])) && surplus.assert(deepEqualTo([]));
        }),
      );
    });

    suite("Channel#mapError", () => {
      test.io(
        "mapError structure confusion",
        Do((Δ) => {
          const exit = Δ(Channel.failNow("err").mapError(() => 1).runCollect.result);
          return exit.assert(fails(strictEqualTo(1)));
        }),
      );
    });
  });

  suite("provide", () => {
    const IntTag = Tag<number>();

    test.io(
      "simple provide",
      Do((Δ) => {
        const res = Δ(Channel.fromIO(IO.service(IntTag)).provideEnvironment(Environment.empty.add(100, IntTag)).run);
        return res.assert(strictEqualTo(100));
      }),
    );

    test.io(
      "provide <*> provide",
      Do((Δ) => {
        const res = Δ(
          Channel.fromIO(IO.service(IntTag))
            .provideEnvironment(Environment.empty.add(100, IntTag))
            .cross(Channel.fromIO(IO.service(IntTag)).provideEnvironment(Environment.empty.add(200, IntTag))).run,
        );
        return res.assert(deepEqualTo([100, 200] as const));
      }),
    );

    test.io(
      "concatMap(provide).provide",
      Do((Δ) => {
        const [elems, done] = Δ(
          Channel.fromIO(IO.service(IntTag))
            .emitCollect.mapOut(([, v]) => v)
            .concatMap((n) =>
              Channel.fromIO(() => IO.service(IntTag).map((m) => [n, m] as const))
                .provideEnvironment(Environment.empty.add(200, IntTag))
                .flatMap((pair) => Channel.writeNow(pair)),
            )
            .provideEnvironment(Environment.empty.add(100, IntTag)).runCollect,
        );
        return elems.toArray.assert(deepEqualTo([[100, 200] as const])) && (done === undefined).assert(isTrue);
      }),
    );

    test.io(
      "provide is modular",
      Do((Δ) => {
        const res = Δ(
          Channel.fromIO(IO.service(IntTag))
            .flatMap((v1) =>
              Channel.fromIO(IO.service(IntTag))
                .provideEnvironment(Environment.empty.add(2, IntTag))
                .flatMap((v2) => Channel.fromIO(IO.service(IntTag)).map((v3) => [v1, v2, v3] as const)),
            )
            .runDrain.provideEnvironment(Environment.empty.add(4, IntTag)),
        );
        return res.assert(deepEqualTo([4, 2, 4] as const));
      }),
    );

    test.io(
      "a finalizer on the left of a pipe doesn't see the environment provided on the right",
      Do((Δ) => {
        const seen  = Δ(Ref.make(0));
        const left  = Channel.writeNow(1).ensuring(IO.serviceWithIO((n) => seen.set(n), IntTag));
        const right = Channel.id<never, number, any>().provideEnvironment(Environment.empty.add(101, IntTag));
        Δ(left.pipeTo(right).runDrain.provideEnvironment(Environment.empty.add(1, IntTag)));
        const value = Δ(seen.get);
        return value.assert(strictEqualTo(1));
      }),
    );
  });

  suite("stack safety", () => {
    const N = 10_000;

    test.io(
      "concatMap is stack safe",
      Do((Δ) => {
        let ch: Channel<never, unknown, unknown, unknown, never, number, void> = Channel.writeNow(1);
        for (let n = 1; n <= N; n++) {
          ch = ch.concatMap(() => Channel.writeNow(n)).asUnit;
        }
        const [conc] = Δ(ch.runCollect);
        return conc.unsafeGet(0).assert(strictEqualTo(N));
      }),
    );

    test.io(
      "flatMap is stack safe",
      Do((Δ) => {
        let ch: Channel<never, unknown, unknown, unknown, never, number, void> = Channel.writeNow(0);
        for (let n = 1; n <= N; n++) {
          ch = ch.flatMap(() => Channel.writeNow(n));
        }
        const [conc] = Δ(ch.runCollect);
        return conc.toArray.assert(deepEqualTo(Array.from({ length: N + 1 }, (_, i) => i)));
      }),
    );
  });

  test.io(
    "cause is propagated on channel interruption",
    Do((Δ) => {
      const promise  = Δ(Future.make<never, void>());
      const finished = Δ(Future.make<never, void>());
      const ref      = Δ(Ref.make<Exit<any, any>>(Exit.unit));
      Δ(
        Channel.fromIO(promise.succeed(undefined) > IO.never)
          .runDrain.onExit((exit) => ref.set(exit))
          .ensuring(finished.succeed(undefined))
          .race(promise.await),
      );
      Δ(finished.await);
      const exit = Δ(ref.get);
      return exit.assert(isInterrupted);
    }),
  );

  test.io(
    "acquireReleaseOutWith acquire is executed uninterruptibly",
    Do((Δ) => {
      const ref     = Δ(Ref.make(0));
      const acquire = ref.update((n) => n + 1) > IO.yieldNow;
      const release = ref.update((n) => n - 1);
      Δ(
        Channel.acquireReleaseOutWith(acquire, () => release)
          .as(Channel.fromIO(IO.never))
          .runDrain.fork.flatMap((fiber) => IO.yieldNow > fiber.interrupt)
          .repeatN(1000),
      );
      const value = Δ(ref.get);
      return value.assert(strictEqualTo(0));
    }),
  );

  test.io(
    "scoped closes the scope",
    Do((Δ) => {
      const ref     = Δ(Ref.make(0));
      const acquire = ref.update((n) => n + 1) > IO.yieldNow;
      const release = ref.update((n) => n - 1);
      const scoped  = IO.acquireRelease(acquire, () => release);
      Δ(
        Channel.unwrapScoped(scoped.as(Channel.fromIO(IO.never)))
          .runDrain.fork.flatMap((fiber) => IO.yieldNow > fiber.interrupt)
          .repeatN(1000),
      );
      const value = Δ(ref.get);
      return value.assert(strictEqualTo(0));
    }),
  );

  test.io(
    "runScoped in uninterruptible region",
    Do((Δ) => {
      Δ(Channel.unit.run.uninterruptible);
      return (undefined as void).assert(completes);
    }),
  );

  test.io(
    "finalizer failure is propagated",
    Do((Δ) => {
      const exit = Δ(Channel.unit.ensuring(IO.halt(new Error("die"))).ensuring(IO.unit).runDrain.result);
      return exit.isFailure().assert(isTrue);
    }),
  );

  test.io(
    "fiberRef values are restored",
    IO.scoped(
      Do((Δ) => {
        const fiberRef = Δ(FiberRef.make(true));
        Δ(Channel.scoped(fiberRef.locallyScoped(false)).runDrain);
        const value = Δ(fiberRef.get);
        return value.assert(isTrue);
      }),
    ),
  );

  suite("pipeTo", () => {
    test.io(
      "id.pipeTo(channel) produces correct results",
      Do((Δ) => {
        const channel = Channel.writeAll([1, 2, 3]);
        const result  = Channel.id<never, unknown, unknown>().pipeTo(channel);
        const [conc]  = Δ(result.runCollect);
        return conc.toArray.assert(deepEqualTo([1, 2, 3]));
      }),
    );

    test.io(
      "id.pipeTo(channel) produces failure",
      Do((Δ) => {
        const channel = Channel.failNow("error");
        const result  = Channel.id<never, unknown, unknown>().pipeTo(channel);
        const exit    = Δ(result.runDrain.result);
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );
  });

  suite("pipeToOrFail", () => {
    test.io(
      "id.pipeToOrFail(channel) produces correct results",
      Do((Δ) => {
        const channel = Channel.writeAll([1, 2, 3]);
        const result  = Channel.id<never, unknown, unknown>().pipeToOrFail(channel);
        const [conc]  = Δ(result.runCollect);
        return conc.toArray.assert(deepEqualTo([1, 2, 3]));
      }),
    );

    test.io(
      "id.pipeToOrFail(channel) produces failure",
      Do((Δ) => {
        const channel = Channel.failNow("error");
        const result  = Channel.id<never, unknown, unknown>().pipeToOrFail(channel);
        const exit    = Δ(result.runDrain.result);
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );

    test.io(
      "channel.pipeToOrFail(id) produces correct results",
      Do((Δ) => {
        const channel = Channel.writeAll([1, 2, 3]);
        const result  = channel.pipeToOrFail(Channel.id());
        const [conc]  = Δ(result.runCollect);
        return conc.toArray.assert(deepEqualTo([1, 2, 3]));
      }),
    );

    test.io(
      "channel.pipeToOrFail(id) produces failure",
      Do((Δ) => {
        const channel = Channel.failNow("error");
        const result  = channel.pipeToOrFail(Channel.id());
        const exit    = Δ(result.runDrain.result);
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );
  });
});
