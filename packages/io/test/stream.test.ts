import type { Sized } from "@fncts/test/control/Sized";
import type { TestResult } from "@fncts/test/data/FailureDetails";

import "@fncts/io/Stream/api/zipAllWith";
import "@fncts/io/Stream/api/zipWith";
import "@fncts/io/Stream/api/zipWithChunks";

import { collectWhileIO, haltWhenFuture, interruptWhenFuture, intersperse, orElseOptional } from "@fncts/io/Stream/api";
import { Take } from "@fncts/io/Stream/internal/Take";
import { anything, deepEqualTo, halts, succeeds } from "@fncts/test/control/Assertion";
import { Gen } from "@fncts/test/control/Gen";
import { TestClock } from "@fncts/test/control/TestClock";

function fromChunks<A>(...chunks: ReadonlyArray<A>[]): Stream<never, never, A> {
  return new Stream(Channel.writeAll(chunks.map((chunk) => Conc.from(chunk))));
}

function fromConcChunks<A>(chunks: Iterable<Conc<A>>): Stream<never, never, A> {
  return new Stream(Channel.writeAll(Array.from(chunks)));
}

function range(start: number, end: number): Stream<never, never, number> {
  return fromChunks(Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i));
}

function tinyConcOf<R, A>(g: Gen<R, A>): Gen<R, Conc<A>> {
  return Gen.intWith({ min: 0, max: 5 }).flatMap((n) => g.concN(n));
}

function tinyArrayOf<R, A>(g: Gen<R, A>): Gen<R, ReadonlyArray<A>> {
  return Gen.intWith({ min: 0, max: 5 }).flatMap((n) => g.arrayN(n));
}

function pureStreamGen<R, A>(a: Gen<R, A>, max: number): Gen<R | Sized, Stream<never, never, A>> {
  if (max === 0) {
    return Gen.constant(Stream.empty);
  }
  return Gen.oneOf(
    Gen.constant(Stream.empty),
    Gen.intWith({ min: 1, max }).flatMap((count) =>
      Gen.small((n) => a.concN(n))
        .arrayN(count)
        .map((chunks) => fromConcChunks(chunks)),
    ),
  );
}

function failingStreamGen<R, A>(a: Gen<R, A>, max: number): Gen<R, Stream<never, string, A>> {
  if (max === 0) {
    return Gen.constant(Stream.fromIO(IO.failNow("fail-case")));
  }
  return Gen.intWith({ min: 1, max }).flatMap((n) =>
    Gen.intWith({ min: 0, max: n - 1 }).zipWith(a.arrayN(n), (failAt, items) =>
      Stream.unfoldIO<readonly [number, number], never, string, A>([failAt, 0], ([remaining, idx]) =>
        idx >= items.length || remaining === 0
          ? IO.failNow("fail-case")
          : IO.succeedNow(Just([items[idx]!, [remaining - 1, idx + 1]] as const)),
      ),
    ),
  );
}

function streamGen<R, A>(a: Gen<R, A>, max: number): Gen<R | Sized, Stream<never, string, A>> {
  return Gen.oneOf(failingStreamGen(a, max), pureStreamGen(a, max));
}

function injectEmptyChunks<R, E, A>(stream: Stream<R, E, A>, pred: (chunk: Conc<A>) => boolean): Stream<R, E, A> {
  return stream.mapChunks((chunk) => (pred(chunk) ? chunk : Conc.empty<A>()));
}

const genIntPred: Gen<never, (n: number) => boolean> = Gen.intWith({ min: 0, max: 100 }).map(
  (seed) => (n: number) => ((Math.imul(n, 31) + seed) & 1) === 0,
);

const genChunkPred = <A>(): Gen<never, (c: Conc<A>) => boolean> =>
  Gen.intWith({ min: 0, max: 100 }).map((seed) => (c: Conc<A>) => ((c.length + seed) & 1) === 0);

const genInt = Gen.intWith({ min: -100, max: 100 });

const pureStreamOfInts: Gen<Sized, Stream<never, never, number>> = Gen.intWith({ min: 0, max: 5 })
  .flatMap((n) => pureStreamGen(genInt, n))
  .zipWith(genChunkPred<number>(), injectEmptyChunks);

const streamOfInts: Gen<Sized, Stream<never, string, number>> = Gen.intWith({ min: 0, max: 5 })
  .flatMap((n) => streamGen(genInt, n))
  .zipWith(genChunkPred<number>(), injectEmptyChunks);

function splitChunks<A>(chunks: Conc<Conc<A>>): Gen<never, Conc<Conc<A>>> {
  const split = (cs: Conc<Conc<A>>): Gen<never, Conc<Conc<A>>> =>
    Gen.intWith({ min: 0, max: Math.max(0, cs.length - 1) }).flatMap((i) => {
      const chunk = cs.unsafeGet(i);
      return Gen.intWith({ min: 0, max: Math.max(0, chunk.length - 1) }).map((j) => {
        const l = chunk.take(j);
        const r = chunk.drop(j);
        return cs
          .take(i)
          .concat(Conc(l, r))
          .concat(cs.drop(i + 1));
      });
    });

  return Gen.oneOf(
    Gen.constant(chunks),
    split(chunks).flatMap((next) => (next.length > 6 ? Gen.constant(next) : splitChunks(next))),
  );
}

interface ChunkCoordination<A> {
  readonly queue: Queue<Exit<Maybe<never>, Conc<A>>>;
  readonly offer: UIO<void>;
  readonly proceed: UIO<void>;
  readonly awaitNext: UIO<void>;
}

function assertWithChunkCoordination<A>(
  chunks: ReadonlyArray<Conc<A>>,
  assertion: (c: ChunkCoordination<A>) => IO<any, any, TestResult>,
): IO<any, any, TestResult> {
  return Do((Δ) => {
    const q  = Δ(Queue.makeUnbounded<Exit<Maybe<never>, Conc<A>>>());
    const ps = Δ(Queue.makeUnbounded<void>());
    const batches: Exit<Maybe<never>, Conc<A>>[][] = chunks.map((chunk, i) =>
      i === chunks.length - 1 ? [Exit.succeed(chunk), Exit.fail(Nothing<never>())] : [Exit.succeed(chunk)],
    );
    const ref                     = Δ(Ref.make(batches));
    const c: ChunkCoordination<A> = {
      queue: q,
      offer: ref
        .modify((xs) => (xs.length === 0 ? [[], []] : [xs[0]!, xs.slice(1)]))
        .flatMap((batch) => q.offerAll(batch)).asUnit,
      proceed: ps.offer(undefined).asUnit as UIO<void>,
      awaitNext: ps.take,
    };
    return Δ(assertion(c));
  });
}

suite("Stream", () => {
  suite("fromIterable", () => {
    test.io(
      "does not emit unused slots in the final chunk",
      Do((Δ) => {
        const empty    = Δ(Stream.fromIterable([], 4).runCollect);
        const short    = Δ(Stream.fromIterable([1, 2], 4).runCollect);
        const last     = Δ(Stream.fromIterable([1, 2, 3, 4, 5], 4).runCollect);
        const defaults = Δ(Stream.fromIterable([1, 2]).runCollect);
        return (
          empty.toArray.assert(deepEqualTo([])) &&
          short.toArray.assert(deepEqualTo([1, 2])) &&
          last.toArray.assert(deepEqualTo([1, 2, 3, 4, 5])) &&
          defaults.toArray.assert(deepEqualTo([1, 2]))
        );
      }).provideEnvironment(Environment.empty),
    );
  });

  suite("zipWith", () => {
    test.io(
      "uses only the unconsumed remainder of either input chunk",
      Do((Δ) => {
        const singletons = Δ(fromChunks([1], [2]).zipWith(fromChunks([10], [20]), (a, b) => a + b).runCollect);
        const leftLonger = Δ(
          fromChunks([1, 2, 3], [4]).zipWith(fromChunks([10], [20, 30, 40]), (a, b) => a + b).runCollect,
        );
        const rightLonger = Δ(
          fromChunks([1], [2, 3, 4]).zipWith(fromChunks([10, 20, 30], [40]), (a, b) => a + b).runCollect,
        );
        return (
          singletons.toArray.assert(deepEqualTo([11, 22])) &&
          leftLonger.toArray.assert(deepEqualTo([11, 22, 33, 44])) &&
          rightLonger.toArray.assert(deepEqualTo([11, 22, 33, 44]))
        );
      }),
    );
  });

  suite("zipWithLatest", () => {
    test.io(
      "skips empty chunks and combines the first nonempty chunks",
      fromChunks([], [1])
        .zipWithLatest(fromChunks([], [2]), (a, b) => a + b)
        .runCollect.map((values) => values.toArray)
        .assertIO(deepEqualTo([3])),
    );
  });

  suite("rechunk", () => {
    test.io(
      "allocates fresh state for every execution",
      Do((Δ) => {
        const stream        = fromChunks([1]).rechunk(2);
        const first         = Δ(stream.runCollect);
        const second        = Δ(stream.runCollect);
        const [left, right] = Δ(stream.runCollect.zipConcurrent(stream.runCollect));
        return (
          first.toArray.assert(deepEqualTo([1])) &&
          second.toArray.assert(deepEqualTo([1])) &&
          left.toArray.assert(deepEqualTo([1])) &&
          right.toArray.assert(deepEqualTo([1]))
        );
      }),
    );

    test.io(
      "treats zero and negative target sizes as one",
      Do((Δ) => {
        const zero     = Δ(fromChunks([1, 2]).rechunk(0).chunks.runCollect);
        const negative = Δ(fromChunks([1, 2]).rechunk(-1).chunks.runCollect);
        return (
          zero.map((chunk) => chunk.toArray).toArray.assert(deepEqualTo([[1], [2]])) &&
          negative.map((chunk) => chunk.toArray).toArray.assert(deepEqualTo([[1], [2]]))
        );
      }),
    );
  });

  suite("sliding", () => {
    test.io(
      "uses integer window counts and emits a trailing partial window",
      fromChunks([1, 2, 3, 4])
        .sliding(3, 2)
        .runCollect.map((windows) => windows.map((window) => window.toArray).toArray)
        .assertIO(
          deepEqualTo([
            [1, 2, 3],
            [3, 4],
          ]),
        ),
    );

    test.io(
      "carries gaps across input chunk boundaries",
      Do((Δ) => {
        const chunked = Δ(fromChunks([1, 2], [3], [4], [5, 6]).sliding(2, 4).runCollect);
        const single  = Δ(fromChunks([1, 2, 3, 4, 5, 6]).sliding(2, 4).runCollect);
        return (
          chunked
            .map((window) => window.toArray)
            .toArray.assert(
              deepEqualTo([
                [1, 2],
                [5, 6],
              ]),
            ) &&
          single
            .map((window) => window.toArray)
            .toArray.assert(
              deepEqualTo([
                [1, 2],
                [5, 6],
              ]),
            )
        );
      }),
    );
  });

  suite("distributedWith", () => {
    test.io(
      "creates exactly the requested number of queues",
      IO.scoped(
        Do((Δ) => {
          const empty  = Δ(Stream.empty.distributedWith(0, 4, () => IO.succeedNow(() => true)));
          const queues = Δ(Stream.empty.distributedWith(2, 4, () => IO.succeedNow(() => true)));
          return empty.length.assert(strictEqualTo(0)) && queues.length.assert(strictEqualTo(2));
        }),
      ),
    );

    test.io(
      "returns queues in the order used by the routing callback",
      IO.scoped(
        Do((Δ) => {
          const queues = Δ(fromChunks([7]).distributedWith(2, 4, () => IO.succeedNow((index) => index === 0)));
          const first  = Δ(queues.unsafeGet(0).take);
          const second = Δ(queues.unsafeGet(1).take);
          return (
            queues.length.assert(strictEqualTo(2)) &&
            first.assert(succeeds(strictEqualTo(7))) &&
            second.assert(fails(isNothing))
          );
        }),
      ),
    );
  });

  suite("aggregateAsyncWithinEither", () => {
    test.io(
      "does not count an empty chunk as consumed input",
      fromChunks<number>([])
        .aggregateAsync(Sink.collectAll<number>())
        .runCollect.map((batches) => batches.length)
        .assertIO(strictEqualTo(0)),
    );

    test.io(
      "flushes the first nonempty chunk after an idle timeout",
      Do((Δ) => {
        const source = Stream.fromIO(IO.sleep((20).milliseconds).as(1)).concat(
          Stream.fromIO<never, never, never>(IO.never),
        );
        const result = Δ(
          source
            .aggregateAsyncWithin(Sink.collectAll<number>(), Schedule.spaced((10).milliseconds))
            .take(1)
            .runCollect.map((batches) => batches.map((batch) => batch.toArray).toArray)
            .timeout((50).milliseconds).fork,
        );
        Δ(TestClock.adjust(50));
        return Δ(result.join.assertIO(isJust(deepEqualTo([[1]]))));
      }),
    );
  });

  test.io(
    "throttleEnforce does not spend tokens on rejected chunks",
    fromChunks([1], [2], [3])
      .throttleEnforce(() => 1, 1, 1000)
      .runCollect.map((values) => values.toArray)
      .assertIO(deepEqualTo([1])),
  );

  suite("mapAccumIO", () => {
    test.io(
      "uses the same state-output tuple order as mapAccum",
      Do((Δ) => {
        const source    = fromChunks([1, 2], [3]);
        const pure      = Δ(source.mapAccum(0, (state, value) => [state + value, state * 10 + value]).runCollect);
        const effectful = Δ(
          source.mapAccumIO(0, (state, value) => IO.succeedNow([state + value, state * 10 + value] as const))
            .runCollect,
        );
        return pure.toArray.assert(deepEqualTo([1, 12, 33])) && effectful.toArray.assert(deepEqualTo([1, 12, 33]));
      }),
    );

    test.io(
      "keeps scanReduceIO accumulation correct with the state-output tuple order",
      fromChunks([1, 2], [3])
        .scanReduceIO((state: number, value) => IO.succeedNow(state + value))
        .runCollect.map((values) => values.toArray)
        .assertIO(deepEqualTo([1, 3, 6])),
    );
  });

  suite("absolve", () => {
    test.io(
      "happy path",
      tinyConcOf(genInt).check((xs) =>
        fromChunks(xs.map((x) => Either.right<string, number>(x)).toArray)
          .absolve.runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo(xs.toArray)),
      ),
    );

    test.io(
      "failure",
      tinyConcOf(genInt).check((xs) =>
        fromChunks(xs.map((x) => Either.right<string, number>(x)).toArray)
          .concat(Stream.succeedNow(Either.left<string, number>("Ouch")))
          .absolve.runCollect.result.assertIO(fails(strictEqualTo("Ouch"))),
      ),
    );

    test.io(
      "round-trip #1",
      tinyConcOf(genInt)
        .zip(Gen.asciiString)
        .check(([xs, s]) =>
          Do((Δ) => {
            const xss    = fromChunks(xs.map((x) => Either.right<string, number>(x)).toArray);
            const stream = xss.concat(Stream.succeedNow(Either.left<string, number>(s))).concat(xss);
            const res1   = Δ(stream.runCollect);
            const res2   = Δ(stream.absolve.either.runCollect);
            return res1.take(res2.length).toArray.assert(deepEqualTo(res2.toArray));
          }),
        ),
    );

    test.io(
      "round-trip #2",
      tinyConcOf(genInt)
        .zip(Gen.asciiString)
        .check(([xs, s]) =>
          Do((Δ) => {
            const stream = fromChunks(xs.toArray).concat(Stream.failNow(s));
            const res1   = Δ(stream.runCollect.result);
            const res2   = Δ(stream.either.absolve.runCollect.result);
            return res1.assert(fails(strictEqualTo(s))) && res2.assert(fails(strictEqualTo(s)));
          }),
        ),
    );
  });

  test.io(
    "filterMap (collect)",
    fromChunks<Either<number, number>>([Either.left(1), Either.right(2), Either.left(3)])
      .filterMap((e) =>
        e.match(
          () => Nothing<number>(),
          (n) => Just(n),
        ),
      )
      .runCollect.map((r) => r.toArray)
      .assertIO(deepEqualTo([2])),
  );

  test.io(
    "changesWith",
    pureStreamOfInts.check((stream) =>
      Do((Δ) => {
        const actual        = Δ(stream.changesWith((a, b) => a === b).runCollect);
        const as            = Δ(stream.runCollect);
        const exp: number[] = [];
        for (const n of as) {
          if (exp.length === 0 || exp[exp.length - 1] !== n) {
            exp.push(n);
          }
        }
        return actual.toArray.assert(deepEqualTo(exp));
      }),
    ),
  );

  suite("collectWhile", () => {
    test.io(
      "collectWhile",
      fromChunks<Maybe<number>>([Just(1), Just(2), Just(3), Nothing(), Just(4)])
        .collectWhile((m) => m)
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3])),
    );

    test.io(
      "collectWhile short circuits",
      Stream.succeedNow<Maybe<number>>(Just(1))
        .concat(Stream.failNow("Ouch"))
        .collectWhile((m) => (m.isNothing() ? Just(1) : Nothing()))
        .runDrain.either.assertIO(isRight(isUnit)),
    );
  });

  suite("collectWhileIO", () => {
    test.io(
      "collectWhileIO",
      collectWhileIO(fromChunks<Maybe<number>>([Just(1), Just(2), Just(3), Nothing(), Just(4)]), (m) =>
        m.map((v) => IO.succeedNow(v * 2)),
      )
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([2, 4, 6])),
    );

    test.io(
      "collectWhileIO short circuits",
      collectWhileIO(Stream.succeedNow<Maybe<number>>(Just(1)).concat(Stream.failNow("Ouch")), (m) =>
        m.isNothing() ? Just(IO.succeedNow(1)) : Nothing(),
      ).runDrain.either.assertIO(isRight(isUnit)),
    );

    test.io(
      "collectWhileIO fails",
      collectWhileIO(Stream.succeedNow<Maybe<number>>(Just(1)).concat(Stream.failNow("Ouch")), (m) =>
        m.isJust() ? Just(IO.succeedNow(1)) : Nothing(),
      ).runDrain.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );

    test.io(
      "collectWhileIO laziness on chunks",
      collectWhileIO(fromChunks([1, 2, 3]), (x) => (x === 3 ? Just(IO.failNow("boom")) : Just(IO.succeedNow(x))))
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.right(1), Either.right(2), Either.left("boom")])),
    );
  });

  suite("concat", () => {
    test.io(
      "concat",
      streamOfInts.zip(streamOfInts).check(([s1, s2]) =>
        Do((Δ) => {
          const chunkConcat  = Δ(s1.runCollect.zipWith(s2.runCollect, (a, b) => a.concat(b)).result);
          const streamConcat = Δ(s1.concat(s2).runCollect.result);
          return streamConcat.isSuccess() && chunkConcat.isSuccess()
            ? streamConcat.value.toArray.assert(deepEqualTo(chunkConcat.value.toArray))
            : true.assert(isTrue);
        }),
      ),
    );
  });

  suite("drain", () => {
    test.io(
      "drain",
      Do((Δ) => {
        const ref = Δ(Ref.make<number[]>([]));
        Δ(range(0, 10).mapIO((i) => ref.update((xs) => [...xs, i])).drain.runDrain);
        const res = Δ(ref.get);
        return res.assert(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
      }),
    );

    test.io(
      "isn't too eager",
      Do((Δ) => {
        const ref = Δ(Ref.make(0));
        const res = Δ(
          Stream.succeedNow(1)
            .tap((n) => ref.set(n))
            .concat(Stream.failNow("fail")).runDrain.either,
        );
        const refRes = Δ(ref.get);
        return refRes.assert(strictEqualTo(1)) && res.assert(isLeft(strictEqualTo("fail")));
      }),
    );
  });

  suite("drop", () => {
    test.io(
      "drop",
      streamOfInts.zip(genInt).check(([s, n]) =>
        Do((Δ) => {
          const dropStreamResult = Δ(s.drop(n).runCollect.result);
          const dropListResult   = Δ(s.runCollect.map((c) => c.drop(n)).result);
          return dropListResult.isSuccess()
            ? dropStreamResult.assert(succeeds(deepEqualTo(dropListResult.value)))
            : true.assert(isTrue);
        }),
      ),
    );

    test.io(
      "doesn't swallow errors",
      Stream.failNow("Ouch")
        .concat(Stream.succeedNow(1))
        .drop(1)
        .runDrain.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );
  });

  test.io(
    "dropUntil",
    pureStreamOfInts.zip(genIntPred).check(([s, p]) =>
      Do((Δ) => {
        const res1 = Δ(s.dropUntil(p).runCollect);
        const res2 = Δ(s.runCollect.map((c) => c.dropWhile((x) => !p(x)).drop(1)));
        return res1.toArray.assert(deepEqualTo(res2.toArray));
      }),
    ),
  );

  suite("dropWhile", () => {
    test.io(
      "dropWhile",
      pureStreamOfInts.zip(genIntPred).check(([s, p]) =>
        Do((Δ) => {
          const res1 = Δ(s.dropWhile(p).runCollect);
          const res2 = Δ(s.runCollect.map((c) => c.dropWhile(p)));
          return res1.toArray.assert(deepEqualTo(res2.toArray));
        }),
      ),
    );

    test.io(
      "short circuits",
      Stream.succeedNow(1)
        .concat(Stream.failNow("Ouch"))
        .take(1)
        .dropWhile(() => true)
        .runDrain.either.assertIO(isRight(isUnit)),
    );
  });

  test.io(
    "filter",
    pureStreamOfInts.zip(genIntPred).check(([s, p]) =>
      Do((Δ) => {
        const res1 = Δ(s.filter(p).runCollect);
        const res2 = Δ(s.runCollect.map((c) => c.filter(p)));
        return res1.toArray.assert(deepEqualTo(res2.toArray));
      }),
    ),
  );

  suite("filterIO", () => {
    test.io(
      "filterIO",
      pureStreamOfInts.zip(genIntPred).check(([s, p]) =>
        Do((Δ) => {
          const res1 = Δ(s.filterIO((x) => IO.succeedNow(p(x))).runCollect);
          const res2 = Δ(s.runCollect.map((c) => c.filter(p)));
          return res1.toArray.assert(deepEqualTo(res2.toArray));
        }),
      ),
    );

    test.io(
      "laziness on chunks",
      fromChunks([1, 2, 3])
        .filterIO((x) => (x === 3 ? IO.failNow("boom") : IO.succeedNow(true)))
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.right(1), Either.right(2), Either.left("boom")])),
    );
  });

  test.io(
    "find",
    pureStreamOfInts.zip(genIntPred).check(([s, p]) =>
      Do((Δ) => {
        const res1 = Δ(s.find(p).runCollect.map((c) => c.head));
        const res2 = Δ(s.runCollect.map((c) => c.find(p)));
        return res1.assert(deepEqualTo(res2));
      }),
    ),
  );

  suite("findIO", () => {
    test.io(
      "findIO",
      pureStreamOfInts.zip(genIntPred).check(([s, p]) =>
        Do((Δ) => {
          const res1 = Δ(s.findIO((x) => IO.succeedNow(p(x))).runCollect.map((c) => c.head));
          const res2 = Δ(s.runCollect.map((c) => c.find(p)));
          return res1.assert(deepEqualTo(res2));
        }),
      ),
    );

    test.io(
      "throws correct error",
      fromChunks([1, 2, 3])
        .findIO((x) => (x === 3 ? IO.failNow("boom") : IO.succeedNow(false)))
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.left("boom")])),
    );
  });

  test.io(
    "flattenChunks",
    tinyConcOf(tinyConcOf(genInt)).check((chunks) =>
      fromConcChunks([chunks])
        .flattenChunks.chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo(chunks.map((c) => c.toArray).toArray)),
    ),
  );

  suite("flattenExitOption", () => {
    test.io(
      "happy path",
      IO.scoped(
        Do((Δ) => {
          const q   = Δ(range(0, 10).toQueue(1));
          const res = Δ(Stream.fromQueue(q).map((t) => t.exit).flattenExitOption.runCollect);
          return res.flatMap((c) => c).toArray.assert(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
        }),
      ),
    );

    test.io(
      "errors",
      Do((Δ) => {
        const err = new Error("boom");
        const res = Δ(
          IO.scoped(
            range(0, 10)
              .concat(Stream.failNow(err))
              .toQueue(1)
              .flatMap((q) => Stream.fromQueue(q).map((t) => t.exit).flattenExitOption.runCollect),
          ).result,
        );
        return res.assert(fails(strictEqualTo(err)));
      }),
    );
  });

  suite("flattenTake", () => {
    test.io(
      "happy path",
      tinyArrayOf(genInt.concN(3)).check((chunks) =>
        fromConcChunks(chunks)
          .mapChunks((c) => Conc.single(Take.chunk(c)))
          .flattenTake.runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo(chunks.flatMap((c) => c.toArray))),
      ),
    );

    test.io(
      "stop collecting on Exit.Failure",
      fromChunks([Take.chunk(Conc(1, 2)), Take.single(3), Take.end])
        .flattenTake.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3])),
    );

    test.io(
      "work with empty chunks",
      fromChunks([Take.chunk(Conc.empty<number>()), Take.chunk(Conc.empty<number>())])
        .flattenTake.runCollect.map((r) => r.length)
        .assertIO(strictEqualTo(0)),
    );

    test.io(
      "work with empty streams",
      fromChunks<Take<never, never>>([])
        .flattenTake.runCollect.map((r) => r.length)
        .assertIO(strictEqualTo(0)),
    );
  });

  suite("flatMap", () => {
    test.io(
      "left identity",
      genInt.zip(Gen.intWith({ min: 0, max: 5 })).check(([x, k]) =>
        Do((Δ) => {
          const f    = (n: number) => fromChunks([n, n + k], [n - k]);
          const res1 = Δ(Stream.succeedNow(x).flatMap(f).runCollect);
          const res2 = Δ(f(x).runCollect);
          return res1.toArray.assert(deepEqualTo(res2.toArray));
        }),
      ),
    );

    test.io(
      "right identity",
      pureStreamOfInts.check((m) =>
        Do((Δ) => {
          const res1 = Δ(m.flatMap((i) => Stream.succeedNow(i)).runCollect);
          const res2 = Δ(m.runCollect);
          return res1.toArray.assert(deepEqualTo(res2.toArray));
        }),
      ),
    );

    test.io(
      "associativity",
      Gen.intWith({ min: 0, max: 2 })
        .flatMap((n) => pureStreamGen(genInt, n))
        .check((m) =>
          Do((Δ) => {
            const f     = (n: number) => fromChunks([n], [n + 1]);
            const g     = (n: number) => fromChunks([n * 2, n * 3]);
            const left  = Δ(m.flatMap(f).flatMap(g).runCollect);
            const right = Δ(m.flatMap((x) => f(x).flatMap(g)).runCollect);
            return left.toArray.assert(deepEqualTo(right.toArray));
          }),
        ),
    );

    test.io(
      "inner finalizers",
      Do((Δ) => {
        const effects = Δ(Ref.make<number[]>([]));
        const push    = (i: number) => effects.update((xs) => [i, ...xs]);
        const latch   = Δ(Future.make<never, void>());
        const fiber   = Δ(
          fromChunks([
            Stream.acquireRelease(push(1), () => push(1)),
            Stream.fromIO(push(2)),
            Stream.acquireRelease(push(3), () => push(3)).concat(
              Stream.fromIO<never, never, never>(latch.succeed(undefined).zipRight(IO.never)),
            ),
          ]).flatMap((s) => s).runDrain.fork,
        );
        Δ(latch.await);
        Δ(fiber.interrupt);
        const result = Δ(effects.get);
        return result.assert(deepEqualTo([3, 3, 2, 1, 1]));
      }),
    );

    test.io(
      "finalizer ordering 1",
      Do((Δ) => {
        const effects = Δ(Ref.make<string[]>([]));
        const push    = (s: string) => effects.update((xs) => [...xs, s]);
        const stream  = Stream.acquireRelease(push("open1"), () => push("close1")).flatMap(() =>
          fromChunks([undefined], [undefined])
            .tap(() => push("use2"))
            .ensuring(push("close2"))
            .flatMap(() =>
              Stream.acquireRelease(push("open3"), () => push("close3")).flatMap(() =>
                fromChunks([undefined], [undefined])
                  .tap(() => push("use4"))
                  .ensuring(push("close4")),
              ),
            ),
        );
        Δ(stream.runDrain);
        const result = Δ(effects.get);
        return result.assert(
          deepEqualTo([
            "open1",
            "use2",
            "open3",
            "use4",
            "use4",
            "close4",
            "close3",
            "use2",
            "open3",
            "use4",
            "use4",
            "close4",
            "close3",
            "close2",
            "close1",
          ]),
        );
      }),
    );

    test.io(
      "finalizer ordering 1 (left-associative)",
      Do((Δ) => {
        const effects = Δ(Ref.make<string[]>([]));
        const push    = (s: string) => effects.update((xs) => [...xs, s]);
        const stream  = Stream.acquireRelease(push("open1"), () => push("close1"))
          .flatMap(() =>
            fromChunks([undefined], [undefined])
              .tap(() => push("use2"))
              .ensuring(push("close2")),
          )
          .flatMap(() => Stream.acquireRelease(push("open3"), () => push("close3")))
          .flatMap(() =>
            fromChunks([undefined], [undefined])
              .tap(() => push("use4"))
              .ensuring(push("close4")),
          );
        Δ(stream.runDrain);
        const result = Δ(effects.get);
        return result.assert(
          deepEqualTo([
            "open1",
            "use2",
            "open3",
            "use4",
            "use4",
            "close4",
            "close3",
            "use2",
            "open3",
            "use4",
            "use4",
            "close4",
            "close3",
            "close2",
            "close1",
          ]),
        );
      }),
    );
  });

  test.io(
    "interleave",
    fromChunks([2, 3])
      .interleave(fromChunks([5, 6, 7]))
      .runCollect.map((r) => r.toArray)
      .assertIO(deepEqualTo([2, 5, 3, 6, 7])),
  );

  test.io(
    "interleaveWith",
    Gen.intWith({ min: 0, max: 5 })
      .flatMap((n) => pureStreamGen(Gen.boolean, n))
      .zip(Gen.intWith({ min: 0, max: 5 }).flatMap((n) => pureStreamGen(genInt, n)))
      .zip(Gen.intWith({ min: 0, max: 5 }).flatMap((n) => pureStreamGen(genInt, n)))
      .check(([[b, s1], s2]) => {
        const expectedInterleave = (
          bs: ReadonlyArray<boolean>,
          xs: ReadonlyArray<number>,
          ys: ReadonlyArray<number>,
        ): number[] => {
          const out: number[] = [];
          let bi              = 0;
          let xi              = 0;
          let yi              = 0;
          while (bi < bs.length && (xi < xs.length || yi < ys.length)) {
            if (bs[bi]) {
              if (xi < xs.length) {
                out.push(xs[xi]!);
                xi++;
              }
            } else if (yi < ys.length) {
              out.push(ys[yi]!);
              yi++;
            }
            bi++;
          }
          return out;
        };
        return Do((Δ) => {
          const actual = Δ(s1.interleaveWith(s2, b).runCollect);
          const bs     = Δ(b.runCollect);
          const xs     = Δ(s1.runCollect);
          const ys     = Δ(s2.runCollect);
          return actual.toArray.assert(deepEqualTo(expectedInterleave(bs.toArray, xs.toArray, ys.toArray)));
        });
      }),
  );

  suite("intersperse", () => {
    test.io(
      "intersperse several",
      intersperse(fromChunks([1, 2, 3, 4]).map(String), "@")
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo(["1", "@", "2", "@", "3", "@", "4"])),
    );

    test.io(
      "intersperse single",
      intersperse(fromChunks([1]).map(String), "@")
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo(["1"])),
    );

    test.io(
      "mkString(Sep) equivalence",
      Gen.intWith({ min: 0, max: 10 })
        .flatMap((count) => Gen.small((n) => genInt.concN(n)).arrayN(count))
        .check((chunks) =>
          Do((Δ) => {
            const stream       = fromConcChunks(chunks);
            const interspersed = Δ(intersperse(stream.map(String), "@").runCollect.map((c) => c.toArray.join("")));
            const regular      = Δ(stream.map(String).runCollect.map((c) => c.toArray.join("@")));
            return interspersed.assert(strictEqualTo(regular));
          }),
        ),
    );

    test.io(
      "intersperse several from repeat effect (#3729)",
      intersperse(Stream.repeatIO(IO.succeedNow(42)).map(String).take(4), "@")
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo(["42", "@", "42", "@", "42", "@", "42"])),
    );

    test.io(
      "intersperse several from repeat effect chunk single element (#3729)",
      intersperse(Stream.repeatIOChunk(IO.succeedNow(Conc.single(42))).map(String), "@")
        .take(4)
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo(["42", "@", "42", "@"])),
    );
  });

  test.io(
    "map",
    pureStreamOfInts.zip(Gen.intWith({ min: 1, max: 10 })).check(([s, k]) =>
      Do((Δ) => {
        const f    = (x: number) => x + k;
        const res1 = Δ(s.map(f).runCollect);
        const res2 = Δ(s.runCollect.map((c) => c.map(f)));
        return res1.toArray.assert(deepEqualTo(res2.toArray));
      }),
    ),
  );

  suite("mapAccum", () => {
    test.io(
      "mapAccum",
      fromChunks([1, 1, 1])
        .mapAccum(0, (acc, el) => [acc + el, acc + el] as const)
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3])),
    );

    test.io(
      "fails the stream when a finalizer of its upstream dies",
      Do((Δ) => {
        const stream = fromChunks([1, 2])
          .ensuring(IO.haltNow("boom"))
          .mapAccum(0, (acc, el) => [acc + el, acc + el] as const);
        const exit = Δ(stream.concat(Stream.succeedNow(3)).runCollect.result);
        return exit.assert(halts(strictEqualTo("boom")));
      }),
    );
  });

  suite("mapAccumIO", () => {
    test.io(
      "happy path",
      fromChunks([1, 1, 1])
        .mapAccumIO(0, (acc, el) => IO.succeedNow([acc + el, acc + el] as const))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3])),
    );

    test.io(
      "keeps the state from one chunk to the next when the effect returns exits",
      fromChunks([1, 2], [3])
        .mapAccumIO(0, (s, n) => Exit.succeed([s + n, s + n] as const))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 3, 6])),
    );

    test.io(
      "error",
      fromChunks([1, 1, 1])
        .mapAccumIO(0, () => IO.failNow("Ouch"))
        .runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );

    test.io(
      "laziness on chunks",
      fromChunks([1, 2, 3])
        .mapAccumIO(undefined as void, (_, x) =>
          x === 3 ? IO.failNow("boom") : IO.succeedNow([undefined as void, x] as const),
        )
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.right(1), Either.right(2), Either.left("boom")])),
    );

    test.io(
      "emits the partial output of a chunk when the effect fails mid-chunk",
      fromChunks([1, 2], [3, 4, 5])
        .mapAccumIO(0, (s, a) => (a === 5 ? IO.failNow("boom") : IO.succeedNow([s + a, s + a] as const)))
        .either.runCollect.map((r) => r.toArray)
        .assertIO(
          deepEqualTo([Either.right(1), Either.right(3), Either.right(6), Either.right(10), Either.left("boom")]),
        ),
    );

    test.io(
      "dies when the effect dies",
      Do((Δ) => {
        const boom = new Error("boom");
        const exit = Δ(
          fromChunks([1, 2, 3]).mapAccumIO(0, (s, a) => (a === 2 ? IO.haltNow(boom) : IO.succeedNow([s, a] as const)))
            .runCollect.result,
        );
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "dies when the function throws",
      Do((Δ) => {
        const boom = new Error("boom");
        const run  = (next: (t: readonly [number, number]) => IO<never, never, readonly [number, number]>) =>
          fromChunks([1, 2, 3]).mapAccumIO(0, (s, a) => {
            if (a === 2) throw boom;
            return next([s, a]);
          }).runCollect.result;
        const exit1 = Δ(run((t) => Exit.succeed(t)));
        const exit2 = Δ(run((t) => IO.succeedNow(t)));
        return exit1.assert(halts(strictEqualTo(boom))) && exit2.assert(halts(strictEqualTo(boom)));
      }),
    );
  });

  suite("upstream failure passthrough", () => {
    const upstream         = Stream.succeedNow(1).concat(Stream.failNow("boom"));
    const checkPassthrough = (stream: Stream<never, string, number>) =>
      stream.either.runCollect.map((r) => r.toArray).assertIO(deepEqualTo([Either.right(1), Either.left("boom")]));

    test.io("collectWhileIO", checkPassthrough(collectWhileIO(upstream, (i) => Just(IO.succeedNow(i)))));
    test.io("mapConcatChunkIO", checkPassthrough(upstream.mapConcatChunkIO((i) => IO.succeedNow(Conc.single(i)))));
    test.io("mapConcatIO", checkPassthrough(upstream.mapConcatIO((i) => IO.succeedNow([i]))));
    test.io("tap", checkPassthrough(upstream.tap(() => IO.unit)));
  });

  test.io(
    "mapConcat",
    pureStreamOfInts.check((s) =>
      Do((Δ) => {
        const f    = (v: number): number[] => [v, v + 1];
        const res1 = Δ(s.mapConcat(f).runCollect);
        const res2 = Δ(s.runCollect.map((c) => c.flatMap((v) => Conc.from(f(v)))));
        return res1.toArray.assert(deepEqualTo(res2.toArray));
      }),
    ),
  );

  test.io(
    "mapConcatChunk",
    pureStreamOfInts.check((s) =>
      Do((Δ) => {
        const f    = (v: number) => Conc(v, v + 1);
        const res1 = Δ(s.mapConcatChunk(f).runCollect);
        const res2 = Δ(s.runCollect.map((c) => c.flatMap(f)));
        return res1.toArray.assert(deepEqualTo(res2.toArray));
      }),
    ),
  );

  suite("mapConcatChunkIO", () => {
    test.io(
      "happy path",
      pureStreamOfInts.check((s) =>
        Do((Δ) => {
          const f    = (v: number) => Conc(v, v + 1);
          const res1 = Δ(s.mapConcatChunkIO((b) => IO.succeedNow(f(b))).runCollect);
          const res2 = Δ(s.runCollect.map((c) => c.flatMap(f)));
          return res1.toArray.assert(deepEqualTo(res2.toArray));
        }),
      ),
    );

    test.io(
      "error",
      fromChunks([1, 2, 3])
        .mapConcatChunkIO(() => IO.failNow("Ouch"))
        .runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );

    test.io(
      "emits one chunk per element, including empty ones",
      fromChunks([1, 2], [3])
        .mapConcatChunkIO((i) => IO.succeedNow(i === 2 ? Conc.empty<number>() : Conc(i, i)))
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo([[1, 1], [], [3, 3]])),
    );

    test.io(
      "emits the elements mapped before a failure",
      fromChunks([1, 2, 3])
        .mapConcatChunkIO((i) => (i === 2 ? IO.failNow("boom") : IO.succeedNow(Conc(i, i))))
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.right(1), Either.right(1), Either.left("boom")])),
    );
  });

  suite("mapConcatIO", () => {
    test.io(
      "happy path",
      pureStreamOfInts.check((s) =>
        Do((Δ) => {
          const f    = (v: number): number[] => [v, v + 1];
          const res1 = Δ(s.mapConcatIO((b) => IO.succeedNow(f(b))).runCollect);
          const res2 = Δ(s.runCollect.map((c) => c.flatMap((v) => Conc.from(f(v)))));
          return res1.toArray.assert(deepEqualTo(res2.toArray));
        }),
      ),
    );

    test.io(
      "error",
      fromChunks([1, 2, 3])
        .mapConcatIO(() => IO.failNow("Ouch"))
        .runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );

    test.io(
      "emits one chunk per element, including empty ones",
      fromChunks([1, 2], [3])
        .mapConcatIO((i) => IO.succeedNow(i === 2 ? ([] as number[]) : [i, i]))
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo([[1, 1], [], [3, 3]])),
    );
  });

  suite("mapIO", () => {
    test.io(
      "IO.foreach equivalence",
      Gen.small((n) => genInt.arrayN(n)).check((data) =>
        Do((Δ) => {
          const f = (n: number) => IO.succeedNow(n * 2);
          const l = Δ(fromChunks(data).mapIO(f).runCollect);
          const r = Δ(IO.foreach(data, f));
          return l.toArray.assert(deepEqualTo(r.toArray));
        }),
      ),
    );

    test.io(
      "laziness on chunks",
      fromChunks([1, 2, 3])
        .mapIO((x) => (x === 3 ? IO.failNow("boom") : IO.succeedNow(x)))
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.right(1), Either.right(2), Either.left("boom")])),
    );
  });

  suite("defaultIfEmpty (orElseIfEmpty)", () => {
    test.io(
      "produce default value if stream is empty",
      Stream.empty
        .defaultIfEmpty(Stream.succeedNow(0))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([0])),
    );

    test.io(
      "consume default stream if stream is empty",
      Stream.empty
        .defaultIfEmpty(range(0, 5))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([0, 1, 2, 3, 4])),
    );

    test.io(
      "ignore default value when stream is not empty",
      Stream.succeedNow(1)
        .defaultIfEmpty(Stream.succeedNow(0))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1])),
    );

    test.io(
      "should throw correct error from default stream",
      Stream.empty.defaultIfEmpty(Stream.failNow("Ouch")).runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );
  });

  suite("rechunk", () => {
    test.io(
      "to smaller chunks",
      fromChunks([1, 2, 3, 4, 5], [6, 7, 8, 9, 10])
        .rechunk(2)
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(
          deepEqualTo([
            [1, 2],
            [3, 4],
            [5, 6],
            [7, 8],
            [9, 10],
          ]),
        ),
    );

    test.io(
      "to larger chunks",
      fromChunks([1, 2], [3, 4], [5, 6], [7, 8], [9, 10])
        .rechunk(5)
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(
          deepEqualTo([
            [1, 2, 3, 4, 5],
            [6, 7, 8, 9, 10],
          ]),
        ),
    );

    test.io(
      "to the same size chunks",
      fromChunks([1, 2], [3, 4], [5, 6], [7, 8], [9, 10])
        .rechunk(2)
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(
          deepEqualTo([
            [1, 2],
            [3, 4],
            [5, 6],
            [7, 8],
            [9, 10],
          ]),
        ),
    );

    test.io(
      "remainder is emitted on completion",
      fromChunks([1, 2], [3, 4], [5, 6], [7, 8], [9, 10])
        .rechunk(3)
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo([[1, 2, 3], [4, 5, 6], [7, 8, 9], [10]])),
    );

    test.io(
      "buffer is emitted on error",
      fromChunks<Either<string, number>>([Either.right(1), Either.right(2)], [Either.left("Boom!"), Either.right(3)])
        .absolve.rechunk(3)
        .either.chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo([[Either.right(1), Either.right(2)], [Either.left("Boom!")]])),
    );

    test.io(
      "to chunk size 1",
      fromChunks([1, 2, 3, 4, 5], [6, 7, 8, 9, 10])
        .rechunk(1)
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo([[1], [2], [3], [4], [5], [6], [7], [8], [9], [10]])),
    );
  });

  suite("scan", () => {
    test.io(
      "scan",
      pureStreamOfInts.check((s) =>
        Do((Δ) => {
          const streamResult = Δ(s.scan(0, (a, b) => a + b).runCollect);
          const xs           = Δ(s.runCollect);
          const expected     = [0];
          for (const x of xs) expected.push(expected[expected.length - 1]! + x);
          return streamResult.toArray.assert(deepEqualTo(expected));
        }),
      ),
    );
  });

  suite("scanReduce", () => {
    test.io(
      "scanReduce",
      pureStreamOfInts.check((s) =>
        Do((Δ) => {
          const streamResult       = Δ(s.scanReduce((a: number, b) => a + b).runCollect);
          const xs                 = Δ(s.runCollect);
          const expected: number[] = [];
          for (const x of xs) expected.push(expected.length === 0 ? x : expected[expected.length - 1]! + x);
          return streamResult.toArray.assert(deepEqualTo(expected));
        }),
      ),
    );

    test.io(
      "passes a null first element to the function",
      fromChunks<string | null>([null, "a", "b"])
        .scanReduce((acc: string | null, s) => `${acc}+${s}`)
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([null, "null+a", "null+a+b"])),
    );
  });

  suite("scanIO", () => {
    test.io(
      "runs the function once per element",
      Do((Δ) => {
        const calls  = Δ(Ref.make(0));
        const stream = fromChunks([1, 2, 3]).scanIO(0, (s, i) => calls.update((c) => c + 1).as(s + i));
        const first  = Δ(stream.runCollect);
        const second = Δ(stream.runCollect);
        const count  = Δ(calls.get);
        return (
          first.toArray.assert(deepEqualTo([0, 1, 3, 6])) &&
          second.toArray.assert(deepEqualTo([0, 1, 3, 6])) &&
          count.assert(strictEqualTo(6))
        );
      }),
    );
  });

  suite("sliding", () => {
    test.io(
      "returns a sliding window",
      Do((Δ) => {
        const expected = [
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
        ];
        const r1 = Δ(fromChunks([1, 2, 3, 4, 5]).sliding(2, 1).runCollect);
        const r2 = Δ(fromChunks([], [1], [], [2, 3, 4, 5]).sliding(2, 1).runCollect);
        const r3 = Δ(
          Stream.empty
            .concat(Stream.succeedNow(1))
            .concat(Stream.empty)
            .concat(Stream.succeedNow(2))
            .concat(fromChunks([3, 4, 5]))
            .sliding(2, 1).runCollect,
        );
        const r4 = Δ(
          Stream.succeedNow(1)
            .concat(Stream.empty)
            .concat(Stream.succeedNow(2))
            .concat(Stream.empty)
            .concat(fromChunks([3, 4, 5]))
            .sliding(2, 1).runCollect,
        );
        const r5 = Δ(
          Stream.fromChunkNow(Conc.single(1))
            .concat(Stream.fromChunkNow(Conc.single(2)))
            .concat(fromChunks([3, 4, 5]))
            .sliding(2, 1).runCollect,
        );
        return (
          r1.map((c) => c.toArray).toArray.assert(deepEqualTo(expected)) &&
          r2.map((c) => c.toArray).toArray.assert(deepEqualTo(expected)) &&
          r3.map((c) => c.toArray).toArray.assert(deepEqualTo(expected)) &&
          r4.map((c) => c.toArray).toArray.assert(deepEqualTo(expected)) &&
          r5.map((c) => c.toArray).toArray.assert(deepEqualTo(expected))
        );
      }),
    );

    test.io(
      "returns all elements if chunkSize is greater than the size of the stream",
      fromChunks([1, 2, 3, 4, 5])
        .sliding(6, 1)
        .runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo([[1, 2, 3, 4, 5]])),
    );

    test.io(
      "is equivalent to Array#sliding",
      pureStreamOfInts
        .zip(Gen.intWith({ min: 1, max: 100 }))
        .zip(Gen.intWith({ min: 1, max: 10 }))
        .check(([[stream, chunkSize], stepSize]) =>
          Do((Δ) => {
            const result1         = Δ(stream.sliding(chunkSize, stepSize).runCollect);
            const arr             = Δ(stream.runCollect.map((c) => c.toArray));
            const exp: number[][] = [];
            for (let i = 0; i < arr.length; i += stepSize) {
              const win = [...arr.slice(i, i + chunkSize)];
              exp.push(win);
              if (i + chunkSize >= arr.length) break;
            }
            return result1.map((c) => c.toArray).toArray.assert(deepEqualTo(exp));
          }),
        ),
    );

    test.io(
      "emits the same windows for every chunking when stepSize is larger than chunkSize",
      Gen.intWith({ min: 0, max: 30 })
        .zip(Gen.intWith({ min: 1, max: 4 }))
        .zip(Gen.intWith({ min: 1, max: 12 }))
        .zip(Gen.intWith({ min: 1, max: 31 }))
        .check(([[[n, chunkSize], stepSize], rechunkSize]) =>
          Do((Δ) => {
            const values = Array.from({ length: n }, (_, i) => i + 1);
            const exp: ReadonlyArray<number>[] = [];
            for (let i = 0; i < values.length; i += stepSize) {
              exp.push(values.slice(i, i + chunkSize));
              if (i + chunkSize >= values.length) break;
            }
            const res = Δ(
              Stream.fromChunkNow(Conc.from(values)).rechunk(rechunkSize).sliding(chunkSize, stepSize).runCollect,
            );
            return res.map((c) => c.toArray).toArray.assert(deepEqualTo(exp));
          }),
        ),
    );

    test.io(
      "fails if upstream produces an error",
      fromChunks([1, 2, 3])
        .concat(Stream.failNow("Ouch"))
        .concat(fromChunks([4, 5]))
        .sliding(2, 1)
        .runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );

    test.io(
      "should return empty chunk when stream is empty",
      Stream.empty
        .sliding(2, 1)
        .runCollect.map((r) => r.length)
        .assertIO(strictEqualTo(0)),
    );

    test.io(
      "emits elements properly when a failure occurs",
      Do((Δ) => {
        const ref    = Δ(Ref.make<ReadonlyArray<number>[]>([]));
        const stream = fromChunks([1, 2, 3, 4], [5, 6, 7], [8]).concat(Stream.failNow("Ouch")).sliding(3, 3);
        const either = Δ(stream.mapIO((chunk) => ref.update((xs) => [...xs, chunk.toArray])).runCollect.either);
        const result = Δ(ref.get);
        return (
          either.assert(isLeft(strictEqualTo("Ouch"))) &&
          result.assert(
            deepEqualTo([
              [1, 2, 3],
              [4, 5, 6],
              [7, 8],
            ]),
          )
        );
      }),
    );
  });

  suite("split", () => {
    test.io(
      "should split properly",
      Do((Δ) => {
        const result0 = Δ(range(0, 10).split((n) => n % 4 === 0).runCollect);
        const result1 = Δ(fromChunks([1, 2], [3, 4], [5, 6], [7, 8, 9], [10]).split((n) => n % 3 === 0).runCollect);
        return (
          result0.map((c) => c.toArray).toArray.assert(deepEqualTo([[1, 2, 3], [5, 6, 7], [9]])) &&
          result1.map((c) => c.toArray).toArray.assert(deepEqualTo([[1, 2], [4, 5], [7, 8], [10]]))
        );
      }),
    );

    test.io(
      "is equivalent to identity when predicate isn't satisfied",
      Gen.intWith({ min: 1, max: 10 })
        .flatMap((n) => pureStreamGen(Gen.intWith({ min: 1, max: 10 }), n))
        .check((stream) =>
          Do((Δ) => {
            const result1 = Δ(stream.split((n) => n % 11 === 0).runCollect);
            const partial = Δ(stream.runCollect);
            const result2 = partial.isEmpty ? [] : [[...partial.toArray]];
            return result1.map((c) => c.toArray).toArray.assert(deepEqualTo(result2));
          }),
        ),
    );

    test.io(
      "should output empty chunk when stream is empty",
      Stream.empty
        .split((n: number) => n % 11 === 0)
        .runCollect.map((r) => r.length)
        .assertIO(strictEqualTo(0)),
    );
  });

  suite("take", () => {
    test.io(
      "take",
      streamOfInts.zip(Gen.intWith({ min: 0, max: 20 })).check(([s, n]) =>
        Do((Δ) => {
          const takeStreamResult = Δ(s.take(n).runCollect.result);
          const takeListResult   = Δ(s.runCollect.map((c) => c.take(n)).result);
          return takeListResult.isSuccess()
            ? takeStreamResult.assert(succeeds(deepEqualTo(takeListResult.value)))
            : true.assert(isTrue);
        }),
      ),
    );

    test.io(
      "take short circuits",
      Do((Δ) => {
        const ran    = Δ(Ref.make(false));
        const stream = Stream.succeedNow(1)
          .concat(Stream.fromIO(ran.set(true)).drain)
          .take(0);
        Δ(stream.runDrain);
        const result = Δ(ran.get);
        return result.assert(isFalse);
      }),
    );

    test.io(
      "take(0) short circuits",
      Stream.fromIO<never, never, never>(IO.never)
        .take(0)
        .runCollect.map((r) => r.length)
        .assertIO(strictEqualTo(0)),
    );

    test.io(
      "take(1) short circuits",
      Stream.succeedNow(1)
        .concat(Stream.fromIO<never, never, never>(IO.never))
        .take(1)
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1])),
    );
  });

  test.io(
    "takeUntil",
    streamOfInts.zip(genIntPred).check(([s, p]) =>
      Do((Δ) => {
        const streamRes = Δ(s.takeUntil(p).runCollect.result);
        const chunkRes  = Δ(
          s.runCollect.map((as) => as.takeWhile((x) => !p(x)).concat(as.dropWhile((x) => !p(x)).take(1))).result,
        );
        return chunkRes.isSuccess() ? streamRes.assert(succeeds(deepEqualTo(chunkRes.value))) : true.assert(isTrue);
      }),
    ),
  );

  test.io(
    "takeUntilIO",
    streamOfInts.zip(genIntPred).check(([s, p]) =>
      Do((Δ) => {
        const streamRes = Δ(s.takeUntilIO((x) => IO.succeedNow(p(x))).runCollect.result);
        const chunkRes  = Δ(
          s.runCollect.map((as) => as.takeWhile((x) => !p(x)).concat(as.dropWhile((x) => !p(x)).take(1))).result,
        );
        return chunkRes.isSuccess() ? streamRes.assert(succeeds(deepEqualTo(chunkRes.value))) : true.assert(isTrue);
      }),
    ),
  );

  test.io(
    "takeUntilIO - laziness on chunks",
    fromChunks([1, 2, 3])
      .takeUntilIO((x) => (x === 2 ? IO.failNow("boom") : IO.succeedNow(false)))
      .either.runCollect.map((r) => r.toArray)
      .assertIO(deepEqualTo([Either.right(1), Either.left("boom")])),
  );

  suite("tap", () => {
    test.io(
      "tap",
      Do((Δ) => {
        const ref = Δ(Ref.make(0));
        const res = Δ(fromChunks([1, 1]).tap((a) => ref.update((n) => n + a)).runCollect);
        const sum = Δ(ref.get);
        return res.toArray.assert(deepEqualTo([1, 1])) && sum.assert(strictEqualTo(2));
      }),
    );

    test.io(
      "laziness on chunks",
      fromChunks([1, 2, 3])
        .tap((x) => (x === 3 ? IO.failNow("error") : IO.unit))
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.right(1), Either.right(2), Either.left("error")])),
    );

    test.io(
      "emits one chunk per element",
      fromChunks([1, 2], [3])
        .tap(() => IO.unit)
        .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
        .assertIO(deepEqualTo([[1], [2], [3]])),
    );

    test.io(
      "runs the effect of an element before emitting it",
      Do((Δ) => {
        const log = Δ(Ref.make<string[]>([]));
        Δ(
          fromChunks([1, 2])
            .tap((i) => log.update((xs) => [...xs, `tap ${i}`]))
            .run(Sink.foreach((i) => log.update((xs) => [...xs, `emit ${i}`]))),
        );
        const res = Δ(log.get);
        return res.assert(deepEqualTo(["tap 1", "emit 1", "tap 2", "emit 2"]));
      }),
    );
  });

  suite("tapBoth", () => {
    test.io(
      "just tap values",
      Do((Δ) => {
        const ref    = Δ(Ref.make(0));
        const values = [1, 1];
        const res    = Δ(
          fromChunks(values).tapBoth(
            (e) => IO.haltNow(`Unexpected attempt to tap an error ${e}`),
            (v) => ref.update((n) => n + v),
          ).runCollect,
        );
        const sum = Δ(ref.get);
        return res.toArray.assert(deepEqualTo(values)) && sum.assert(strictEqualTo(2));
      }),
    );

    test.io(
      "just tap an error",
      Do((Δ) => {
        const ref = Δ(Ref.make(""));
        const res = Δ(
          Stream.failNow("Ouch").tapBoth(
            (err) => ref.update((s) => s + err),
            (v) => IO.haltNow(`Unexpected attempt to tap a value ${v}`),
          ).runCollect.either,
        );
        const err = Δ(ref.get);
        return res.assert(isLeft(strictEqualTo("Ouch"))) && err.assert(strictEqualTo("Ouch"));
      }),
    );

    test.io(
      "tap values and then error",
      Do((Δ) => {
        const error  = Δ(Ref.make(""));
        const sum    = Δ(Ref.make(0));
        const stream = fromChunks([1, 1]).concat(Stream.failNow("Ouch"));
        const res    = Δ(
          stream.tapBoth(
            (err) => error.update((s) => s + err),
            (v) => sum.update((n) => n + v),
          ).runCollect.either,
        );
        const s = Δ(sum.get);
        const e = Δ(error.get);
        return (
          s.assert(strictEqualTo(2)) && res.assert(isLeft(strictEqualTo("Ouch"))) && e.assert(strictEqualTo("Ouch"))
        );
      }),
    );

    test.io(
      "tap chunks lazily",
      (fromChunks([1, 2, 3]) as Stream<never, string, number>)
        .tapBoth(
          () => IO.unit,
          (x) => (x === 3 ? IO.failNow("error") : IO.unit),
        )
        .either.runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.right(1), Either.right(2), Either.left("error")])),
    );
  });

  suite("tapSink", () => {
    test.io(
      "sink that is done after stream",
      Do((Δ) => {
        const ref      = Δ(Ref.make(0));
        const sink     = Sink.foreach<never, never, number>((n) => ref.update((s) => s + n));
        const elements = Δ(fromChunks([1, 1, 2, 3, 5, 8]).tapSink(sink).runCollect);
        const done     = Δ(ref.get);
        return elements.toArray.assert(deepEqualTo([1, 1, 2, 3, 5, 8])) && done.assert(strictEqualTo(20));
      }),
    );

    test.io(
      "sink that is done before stream",
      Do((Δ) => {
        const ref  = Δ(Ref.make(0));
        const sink = Sink.collectAllN<number>(3)
          .map((c) => c.foldLeft(0, (a, b) => a + b))
          .mapIO((n) => ref.update((s) => s + n));
        const elements = Δ(fromChunks([1, 1, 2, 3, 5, 8]).rechunk(1).tapSink(sink).runCollect);
        const done     = Δ(ref.get);
        return elements.toArray.assert(deepEqualTo([1, 1, 2, 3, 5, 8])) && done.assert(strictEqualTo(4));
      }),
    );

    test.io(
      "sink that fails before stream",
      Do((Δ) => {
        const sink = Sink.failNow("error");
        const exit = Δ(fromChunks([1, 1, 2, 3, 5, 8]).tapSink(sink).runDrain.result);
        return exit.assert(fails(strictEqualTo("error")));
      }),
    );

    test.io(
      "sends the elements of every run to the sink",
      Do((Δ) => {
        const ref    = Δ(Ref.make<number[]>([]));
        const sink   = Sink.foreach<never, never, number>((n) => ref.update((xs) => [...xs, n]));
        const stream = fromChunks([1, 2, 3]).tapSink(sink);
        const first  = Δ(stream.runCollect);
        const second = Δ(stream.runCollect);
        const tapped = Δ(ref.get);
        return (
          first.toArray.assert(deepEqualTo([1, 2, 3])) &&
          second.toArray.assert(deepEqualTo([1, 2, 3])) &&
          tapped.assert(deepEqualTo([1, 2, 3, 1, 2, 3]))
        );
      }),
    );
  });

  suite("zipWith (upstream)", () => {
    test.io(
      "zipWith is associative",
      tinyArrayOf(genInt.concN(3))
        .zip(tinyArrayOf(genInt.concN(3)))
        .check(([l, r]) =>
          Do((Δ) => {
            const lf  = l.flatMap((c) => c.toArray);
            const rf  = r.flatMap((c) => c.toArray);
            const len = Math.min(lf.length, rf.length);
            const exp = Array.from({ length: len }, (_, i) => [lf[i]!, rf[i]!] as const);
            const res = Δ(fromConcChunks(l).zipWith(fromConcChunks(r), (a, b) => [a, b] as const).runCollect);
            return res.toArray.assert(deepEqualTo(exp));
          }),
        ),
    );

    test.io(
      "zipWith prioritizes failure",
      Stream.fromIO<never, never, never>(IO.never)
        .zipWith(Stream.failNow("Ouch"), () => undefined)
        .runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );

    test.io(
      "zipWith dies if one of the streams throws an exception",
      Stream.succeedNow(1)
        .flatMap(() =>
          Stream.fromIO(
            IO.defer<never, never, number>(() => {
              throw new Error("outch");
            }),
          ),
        )
        .zipWith(Stream.succeedNow(1), (a, b) => [a, b] as const)
        .runCollect.result.assertIO(halts(anything)),
    );

    test.io(
      "zip in uninterruptible region",
      Stream.succeedNow(1)
        .zipWith(Stream.succeedNow(2), (a, b) => [a, b] as const)
        .runDrain.uninterruptible.as(true.assert(isTrue)),
    );
  });

  suite("zipAllWith", () => {
    test.io(
      "zipAllWith",
      tinyArrayOf(genInt.concN(3).filter((c) => c.length > 0))
        .zip(tinyArrayOf(genInt.concN(3).filter((c) => c.length > 0)))
        .check(([l, r]) =>
          Do((Δ) => {
            const lf  = l.flatMap((c) => c.toArray);
            const rf  = r.flatMap((c) => c.toArray);
            const len = Math.max(lf.length, rf.length);
            const exp = Array.from(
              { length: len },
              (_, i) =>
                [
                  i < lf.length ? Just(lf[i]!) : Nothing<number>(),
                  i < rf.length ? Just(rf[i]!) : Nothing<number>(),
                ] as const,
            );
            const res = Δ(
              fromConcChunks(l).zipAllWith(
                fromConcChunks(r),
                (a) => [Just(a), Nothing<number>()] as const,
                (b) => [Nothing<number>(), Just(b)] as const,
                (a, b) => [Just(a), Just(b)] as const,
              ).runCollect,
            );
            return res.toArray.assert(deepEqualTo(exp));
          }),
        ),
    );

    test.io(
      "zipAllWith prioritizes failure",
      Stream.fromIO<never, never, never>(IO.never)
        .zipAllWith(
          Stream.failNow("Ouch"),
          (a) => a,
          (b) => b,
          (a) => a,
        )
        .runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
    );
  });

  test.io(
    "zipWithIndex",
    pureStreamOfInts.check((s) =>
      Do((Δ) => {
        const res1 = Δ(s.zipWithIndex.runCollect);
        const res2 = Δ(s.runCollect.map((c) => c.toArray.map((v, i) => [v, i] as const)));
        return res1.toArray.assert(deepEqualTo(res2));
      }),
    ),
  );

  suite("zipWithLatest (upstream)", () => {
    test.io(
      "ends without elements when one side ends before emitting",
      Stream.empty
        .zipWithLatest(fromChunks([1, 2]), (a, b) => [a, b] as const)
        .runCollect.map((r) => r.length)
        .assertIO(strictEqualTo(0)),
    );

    test.io(
      "fails when one side fails before emitting",
      Stream.failNow("boom")
        .zipWithLatest(fromChunks([1, 2]), (a, b) => [a, b] as const)
        .runCollect.result.assertIO(fails(strictEqualTo("boom"))),
    );

    test.io(
      "gives the same result when run twice",
      Do((Δ) => {
        const stream = Stream.succeedNow(1).zipWithLatest(fromChunks([10], [20]), (a, b) => a + b);
        const first  = Δ(stream.runCollect);
        const second = Δ(stream.runCollect);
        return first.toArray.assert(deepEqualTo([11, 21])) && second.toArray.assert(deepEqualTo([11, 21]));
      }),
    );

    test.io(
      "preserves partial ordering of stream elements",
      Gen.intWith({ min: 0, max: 5 })
        .flatMap((n) => Gen.intWith({ min: 1, max: 100 }).concN(n))
        .map((c) => Conc.from([...c.toArray].sort((a, b) => a - b)))
        .flatMap((c) => splitChunks(Conc.single(c)))
        .zip(
          Gen.intWith({ min: 0, max: 5 })
            .flatMap((n) => Gen.intWith({ min: 1, max: 100 }).concN(n))
            .map((c) => Conc.from([...c.toArray].sort((a, b) => a - b)))
            .flatMap((c) => splitChunks(Conc.single(c))),
        )
        .check(([lc, rc]) =>
          Do((Δ) => {
            const out    = Δ(fromConcChunks(lc).zipWithLatest(fromConcChunks(rc), (a, b) => a + b).runCollect);
            const arr    = out.toArray;
            const sorted = arr.every((v, i) => i === 0 || arr[i - 1]! <= v);
            return sorted.assert(isTrue);
          }),
        ),
    );
  });

  suite("Constructors", () => {
    const StrTag = Tag<string>();
    const NumTag = Tag<number>();

    test.io(
      "rechunk",
      tinyConcOf(genInt.concN(3))
        .zip(Gen.intWith({ min: 1, max: 100 }))
        .check(([chunks, n]) =>
          Do((Δ) => {
            const flat            = chunks.toArray.flatMap((c) => c.toArray);
            const exp: number[][] = [];
            for (let i = 0; i < flat.length; i += n) {
              exp.push(flat.slice(i, i + n));
            }
            const actual = Δ(fromConcChunks(chunks).rechunk(n).chunks.runCollect);
            return actual.map((c) => c.toArray).toArray.assert(deepEqualTo(exp));
          }),
        ),
    );

    test.io(
      "environment",
      Stream.environment<string>()
        .map((env) => env.get(StrTag))
        .provideEnvironment(Environment.empty.add("test", StrTag))
        .runCollect.map((c) => c.head)
        .assertIO(isJust(strictEqualTo("test"))),
    );

    test.io(
      "environmentWith",
      Stream.environmentWith<string, string>((env) => env.get(StrTag))
        .provideEnvironment(Environment.empty.add("test", StrTag))
        .runCollect.map((c) => c.head)
        .assertIO(isJust(strictEqualTo("test"))),
    );

    suite("environmentWithIO", () => {
      test.io(
        "succeeds",
        Stream.environmentWithIO<string, never, never, string>((env) => IO.succeedNow(env.get(StrTag)))
          .provideEnvironment(Environment.empty.add("test", StrTag))
          .runCollect.map((c) => c.head)
          .assertIO(isJust(strictEqualTo("test"))),
      );

      test.io(
        "fails",
        Stream.environmentWithIO<number, never, string, never>(() => IO.failNow("fail"))
          .provideEnvironment(Environment.empty.add(0, NumTag))
          .runCollect.result.assertIO(fails(strictEqualTo("fail"))),
      );
    });

    suite("environmentWithStream", () => {
      test.io(
        "succeeds",
        Stream.environmentWithStream<string, never, never, string>((env) => Stream.succeedNow(env.get(StrTag)))
          .provideEnvironment(Environment.empty.add("test", StrTag))
          .runCollect.map((c) => c.head)
          .assertIO(isJust(strictEqualTo("test"))),
      );

      test.io(
        "fails",
        Stream.environmentWithStream<number, never, string, never>(() => Stream.failNow("fail"))
          .provideEnvironment(Environment.empty.add(0, NumTag))
          .runCollect.result.assertIO(fails(strictEqualTo("fail"))),
      );

      test.io(
        "calls f once per run",
        Do((Δ) => {
          let calls    = 0;
          const stream = Stream.environmentWithStream<number, never, never, number>((env) => {
            calls++;
            return Stream.succeedNow(env.get(NumTag));
          }).provideEnvironment(Environment.empty.add(1, NumTag));
          const before = calls;
          const first  = Δ(stream.runCollect);
          const second = Δ(stream.runCollect);
          return (
            before.assert(strictEqualTo(0)) &&
            first.toArray.assert(deepEqualTo([1])) &&
            second.toArray.assert(deepEqualTo([1])) &&
            calls.assert(strictEqualTo(2))
          );
        }),
      );

      test.io(
        "keeps the chunks of the stream f returns",
        Stream.environmentWithStream<number, never, never, number>(
          () => new Stream(Channel.writeAll([Conc(1, 2), Conc.empty<number>(), Conc.single(3)])),
        )
          .provideEnvironment(Environment.empty.add(0, NumTag))
          .chunks.runCollect.map((c) => c.map((ch) => ch.toArray).toArray)
          .assertIO(deepEqualTo([[1, 2], [], [3]])),
      );

      test.io(
        "dies when f throws",
        Do((Δ) => {
          const boom   = new Error("boom");
          const stream = Stream.environmentWithStream<number, never, never, number>(() => {
            throw boom;
          }).provideEnvironment(Environment.empty.add(0, NumTag));
          const exit   = Δ(stream.runCollect.result);
          const caught = Δ(stream.catchAllCause((cause) => Stream.succeedNow(cause.haltMaybe)).runCollect);
          return exit.assert(halts(strictEqualTo(boom))) && caught.toArray.assert(deepEqualTo([Just(boom)]));
        }),
      );
    });

    test.io(
      "execute",
      Do((Δ) => {
        const ref = Δ(Ref.make<number[]>([]));
        Δ(Stream.execute(ref.set([1])).runDrain);
        const l = Δ(ref.get);
        return l.assert(deepEqualTo([1]));
      }),
    );

    test.io(
      "forever",
      Stream.succeedNow(1)
        .forever.take(10)
        .runCollect.map((c) => c.toArray.reduce((a, b) => a + b, 0))
        .assertIO(strictEqualTo(10)),
    );

    test.io(
      "provideLayer",
      Stream.fromIO(IO.service(NumTag)).provideLayer(Layer.succeedNow(1, NumTag)).runDrain.as(true.assert(isTrue)),
    );

    test.io(
      "fromChunk",
      Gen.small((n) => genInt.concN(n)).check((c) =>
        Stream.fromChunk(c)
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo(c.toArray)),
      ),
    );

    test.io(
      "fromChunkNow empty",
      Stream.fromChunkNow(Conc.empty<number>())
        .chunks.runCollect.map((r) => r.length)
        .assertIO(strictEqualTo(0)),
    );

    test.io(
      "fromIO failure",
      Stream.fromIO(IO.failNow("error")).runCollect.either.assertIO(isLeft(strictEqualTo("error"))),
    );

    suite("fromIOMaybe", () => {
      test.io(
        "emit one element with success",
        Stream.fromIOMaybe<never, number, number>(IO.succeedNow(5))
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([5])),
      );

      test.io(
        "emit one element with failure",
        Stream.fromIOMaybe<never, number, number>(IO.failNow(Just(5))).runCollect.either.assertIO(
          isLeft(strictEqualTo(5)),
        ),
      );

      test.io(
        "do not emit any element",
        Stream.fromIOMaybe<never, number, number>(IO.failNow(Nothing()))
          .runCollect.map((r) => r.length)
          .assertIO(strictEqualTo(0)),
      );
    });

    test.io(
      "fromIterable",
      Gen.small((n) => genInt.arrayN(n)).check((xs) =>
        Stream.fromIterable(xs)
          .provideEnvironment(Environment.empty)
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo(xs)),
      ),
    );

    test.io(
      "fromIterable is safe with very large collections",
      Stream.fromIterable(
        (function* () {
          for (let i = 1; i <= 100_000; i++) yield i;
        })(),
      )
        .provideEnvironment(Environment.empty)
        .runDrain.as(true.assert(isTrue)),
    );

    suite("fromQueue", () => {
      test.io(
        "chunks up to the max chunk size",
        Do((Δ) => {
          const queue = Δ(Queue.makeUnbounded<number>());
          Δ(queue.offerAll([1, 2, 3, 4, 5, 6, 7]));
          const result = Δ(Stream.fromQueue(queue, 2).chunks.take(3).runCollect);
          return result.toArray.every((c) => c.length <= 2).assert(isTrue);
        }),
      );
    });

    suite("repeatIO", () => {
      test.io(
        "emits repeated element",
        Stream.repeatIO(IO.succeedNow(1))
          .take(2)
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([1, 1])),
      );

      test.io(
        "evaluates the effect on each pull",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const res = Δ(Stream.repeatIO(ref.updateAndGet((n) => n + 1)).take(3).runCollect);
          const n   = Δ(ref.get);
          return res.toArray.assert(deepEqualTo([1, 2, 3])) && n.assert(strictEqualTo(3));
        }),
      );

      test.io(
        "fails with the first error of the effect and stops evaluating it",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const fa  = ref.updateAndGet((n) => n + 1).flatMap((n) => (n >= 3 ? IO.failNow("boom") : IO.succeedNow(n)));
          const res = Δ(Stream.repeatIO(fa).runCollect.result);
          const n   = Δ(ref.get);
          return res.assert(fails(strictEqualTo("boom"))) && n.assert(strictEqualTo(3));
        }),
      );

      test.io(
        "does not catch defects",
        Do((Δ) => {
          const ex  = new Error("boom");
          const res = Δ(Stream.repeatIO(IO.haltNow(ex)).runCollect.result);
          return res.assert(halts(strictEqualTo(ex)));
        }),
      );
    });

    suite("repeatIOMaybe", () => {
      test.io(
        "emit elements",
        Stream.repeatIOMaybe(IO.succeedNow(1))
          .take(2)
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([1, 1])),
      );

      test.io(
        "emit elements until pull fails with Nothing",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const fa  = ref
            .updateAndGet((n) => n + 1)
            .flatMap((n) => (n >= 5 ? IO.failNow(Nothing<string>()) : IO.succeedNow(n)));
          const res = Δ(Stream.repeatIOMaybe(fa).take(10).runCollect);
          return res.toArray.assert(deepEqualTo([1, 2, 3, 4]));
        }),
      );

      test.io(
        "stops evaluating the effect once it fails with Nothing",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          Δ(
            IO.scoped(
              Stream.repeatIOMaybe(
                ref.updateAndGet((n) => n + 1).zipRight(IO.failNow(Nothing<string>())),
              ).toPull.flatMap((pull) => pull.ignore.zipRight(pull.ignore)),
            ),
          );
          const result = Δ(ref.get);
          return result.assert(strictEqualTo(1));
        }),
      );

      test.io(
        "fails when the effect fails with Just",
        Stream.repeatIOMaybe<never, string, number>(IO.failNow(Just("boom"))).runCollect.result.assertIO(
          fails(strictEqualTo("boom")),
        ),
      );

      test.io(
        "stops evaluating the effect once it fails with Just",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const fa  = ref
            .updateAndGet((n) => n + 1)
            .flatMap((n) => (n >= 3 ? IO.failNow(Just("boom")) : IO.succeedNow(n)));
          const res = Δ(Stream.repeatIOMaybe(fa).runCollect.result);
          const n   = Δ(ref.get);
          return res.assert(fails(strictEqualTo("boom"))) && n.assert(strictEqualTo(3));
        }),
      );
    });

    suite("repeatIOChunk", () => {
      test.io(
        "emits each chunk of the effect, including empty ones",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const fa  = ref.updateAndGet((n) => n + 1).map((n) => (n % 2 === 0 ? Conc.empty<number>() : Conc(n, n)));
          const res = Δ(Stream.repeatIOChunk(fa).chunks.take(4).runCollect);
          return res.map((c) => c.toArray).toArray.assert(deepEqualTo([[1, 1], [], [3, 3], []]));
        }),
      );

      test.io(
        "fails with the first error of the effect",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const fa  = ref
            .updateAndGet((n) => n + 1)
            .flatMap((n) => (n >= 3 ? IO.failNow("boom") : IO.succeedNow(Conc.single(n))));
          const res = Δ(Stream.repeatIOChunk(fa).runCollect.result);
          const n   = Δ(ref.get);
          return res.assert(fails(strictEqualTo("boom"))) && n.assert(strictEqualTo(3));
        }),
      );
    });

    suite("repeatIOChunkMaybe", () => {
      test.io(
        "emits chunks until the effect fails with Nothing",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const fa  = ref
            .updateAndGet((n) => n + 1)
            .flatMap((n) => (n >= 3 ? IO.failNow(Nothing<string>()) : IO.succeedNow(Conc(n, n))));
          const res = Δ(Stream.repeatIOChunkMaybe(fa).runCollect);
          const n   = Δ(ref.get);
          return res.toArray.assert(deepEqualTo([1, 1, 2, 2])) && n.assert(strictEqualTo(3));
        }),
      );

      test.io(
        "fails when the effect fails with Just",
        Stream.repeatIOChunkMaybe<never, string, Conc<number>>(IO.failNow(Just("boom"))).runCollect.result.assertIO(
          fails(strictEqualTo("boom")),
        ),
      );

      test.io(
        "stops evaluating the effect once it fails with Just",
        Do((Δ) => {
          const ref = Δ(Ref.make(0));
          const fa  = ref
            .updateAndGet((n) => n + 1)
            .flatMap((n) => (n >= 3 ? IO.failNow(Just("boom")) : IO.succeedNow(Conc.single(n))));
          const res = Δ(Stream.repeatIOChunkMaybe(fa).runCollect.result);
          const n   = Δ(ref.get);
          return res.assert(fails(strictEqualTo("boom"))) && n.assert(strictEqualTo(3));
        }),
      );

      test.io(
        "does not catch defects",
        Do((Δ) => {
          const ex  = new Error("boom");
          const res = Δ(Stream.repeatIOChunkMaybe<never, string, number>(IO.haltNow(ex)).runCollect.result);
          return res.assert(halts(strictEqualTo(ex)));
        }),
      );
    });

    suite("unfold", () => {
      test.io(
        "unfold",
        Stream.unfold(0, (i) => (i < 10 ? Just([i, i + 1] as const) : Nothing()))
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])),
      );

      test.io(
        "unfold emits one chunk per element",
        Stream.unfold(0, (i) => (i < 3 ? Just([i, i + 1] as const) : Nothing()))
          .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
          .assertIO(deepEqualTo([[0], [1], [2]])),
      );

      test.io(
        "unfold is lazy and can be run more than once",
        Do((Δ) => {
          let calls    = 0;
          const stream = Stream.unfold(0, (i) => {
            calls++;
            return i < 3 ? Just([i, i + 1] as const) : Nothing();
          });
          const before = calls;
          const first  = Δ(stream.runCollect);
          const second = Δ(stream.runCollect);
          return (
            before.assert(strictEqualTo(0)) &&
            first.toArray.assert(deepEqualTo([0, 1, 2])) &&
            second.toArray.assert(deepEqualTo([0, 1, 2])) &&
            calls.assert(strictEqualTo(8))
          );
        }),
      );

      test.io(
        "unfoldChunk",
        Stream.unfoldChunk(0, (i) => (i < 10 ? Just([Conc(i, i + 1), i + 2] as const) : Nothing()))
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])),
      );

      test.io(
        "unfoldChunkIO",
        Stream.unfoldChunkIO(0, (i) =>
          i < 10 ? IO.succeedNow(Just([Conc(i, i + 1), i + 2] as const)) : IO.succeedNow(Nothing()),
        )
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])),
      );

      test.io(
        "unfoldIO",
        Stream.unfoldIO(0, (i) => (i < 10 ? IO.succeedNow(Just([i, i + 1] as const)) : IO.succeedNow(Nothing())))
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])),
      );

      test.io(
        "unfoldIO emits one chunk per element",
        Stream.unfoldIO(0, (i) => (i < 3 ? IO.succeedNow(Just([i, i + 1] as const)) : IO.succeedNow(Nothing())))
          .chunks.runCollect.map((r) => r.map((c) => c.toArray).toArray)
          .assertIO(deepEqualTo([[0], [1], [2]])),
      );

      test.io(
        "unfoldIO emits the elements before a failure, then fails",
        Stream.unfoldIO<number, never, string, number>(0, (i) =>
          i === 2 ? IO.failNow("boom") : IO.succeedNow(Just([i, i + 1] as const)),
        )
          .either.runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([Either.right(0), Either.right(1), Either.left("boom")])),
      );
    });

    test.io(
      "unwrapScoped",
      Do((Δ) => {
        const log     = Δ(Ref.make<string[]>([]));
        const promise = Δ(Future.make<never, void>());
        const stream  = Stream.unwrapScoped(
          IO.acquireRelease(
            // workaround: tsplus LazyArgument omits thunk on fluent call with inline arrow
            () => log.update((xs) => [...xs, "acquire outer"]),
            () => log.update((xs) => [...xs, "release outer"]),
          )
            .zipRight(IO.defer(() => promise.succeed(undefined).zipRight(IO.never)))
            .zipRight(IO.succeedNow(fromChunks([1, 2, 3]))),
        );
        const fiber = Δ(stream.runDrain.fork);
        Δ(promise.await);
        Δ(fiber.interrupt);
        const output = Δ(log.get);
        return output.assert(deepEqualTo(["acquire outer", "release outer"]));
      }),
    );
  });

  suite("acquireRelease", () => {
    test.io(
      "acquireRelease",
      Do((Δ) => {
        const done   = Δ(Ref.make(false));
        const stream = Stream.acquireRelease(IO.succeedNow([0, 1, 2]), () => done.set(true)).flatMap((xs) =>
          fromChunks(xs),
        );
        const result   = Δ(stream.runCollect);
        const released = Δ(done.get);
        return result.toArray.assert(deepEqualTo([0, 1, 2])) && released.assert(isTrue);
      }),
    );

    test.io(
      "acquireRelease short circuits",
      Do((Δ) => {
        const done   = Δ(Ref.make(false));
        const stream = Stream.acquireRelease(IO.succeedNow([0, 1, 2, 3]), () => done.set(true))
          .flatMap((xs) => fromChunks(xs))
          .take(2);
        const result   = Δ(stream.runCollect);
        const released = Δ(done.get);
        return result.toArray.assert(deepEqualTo([0, 1])) && released.assert(isTrue);
      }),
    );

    test.io(
      "no acquisition when short circuiting",
      Do((Δ) => {
        const acquired = Δ(Ref.make(false));
        const stream   = Stream.succeedNow(1)
          .concat(Stream.acquireRelease(acquired.set(true), () => IO.unit))
          .take(0);
        Δ(stream.runDrain);
        const result = Δ(acquired.get);
        return result.assert(isFalse);
      }),
    );

    test.io(
      "releases when there are defects",
      Do((Δ) => {
        const ref = Δ(Ref.make(false));
        Δ(
          Stream.acquireRelease(IO.unit, () => ref.set(true)).flatMap(() => Stream.fromIO(IO.haltNow("boom"))).runDrain
            .result,
        );
        const released = Δ(ref.get);
        return released.assert(isTrue);
      }),
    );

    test.io(
      "flatMap associativity doesn't affect acquire release lifetime",
      Do((Δ) => {
        const leftAssoc = Δ(
          Stream.acquireRelease(Ref.make(true), (r) => r.set(false))
            .flatMap((r) => Stream.succeedNow(r))
            .flatMap((r) => Stream.fromIO(r.get))
            .runCollect.map((c) => c.head),
        );
        const rightAssoc = Δ(
          Stream.acquireRelease(Ref.make(true), (r) => r.set(false))
            .flatMap((r) => Stream.succeedNow(r).flatMap((r2) => Stream.fromIO(r2.get)))
            .runCollect.map((c) => c.head),
        );
        return leftAssoc.assert(isJust(isTrue)) && rightAssoc.assert(isJust(isTrue));
      }),
    );

    test.io(
      "propagates errors",
      Stream.acquireRelease(IO.unit, () => IO.haltNow("die")).runCollect.result.assertIO(halts(anything)),
    );
  });

  suite("catchAllCause", () => {
    test.io(
      "recovery from errors",
      fromChunks([1, 2])
        .concat(Stream.failNow("Boom"))
        .catchAllCause(() => fromChunks([3, 4]))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3, 4])),
    );

    test.io(
      "recovery from defects",
      fromChunks([1, 2])
        .concat(Stream.haltNow("Boom"))
        .catchAllCause(() => fromChunks([3, 4]))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3, 4])),
    );

    test.io(
      "happy path",
      fromChunks([1, 2])
        .catchAllCause(() => fromChunks([3, 4]))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2])),
    );

    test.io(
      "executes finalizers",
      Do((Δ) => {
        const fins = Δ(Ref.make<string[]>([]));
        const s1   = fromChunks([1, 2])
          .concat(Stream.failNow("Boom"))
          .ensuring(fins.update((xs) => ["s1", ...xs]));
        const s2 = fromChunks([3, 4])
          .concat(Stream.failNow("Boom"))
          .ensuring(fins.update((xs) => ["s2", ...xs]));
        Δ(s1.catchAllCause(() => s2).runCollect.result);
        const result = Δ(fins.get);
        return result.assert(deepEqualTo(["s2", "s1"]));
      }),
    );

    test.io(
      "propagates the right Exit value to the failing stream (#3609)",
      Do((Δ) => {
        const ref = Δ(Ref.make<Exit<any, any>>(Exit.unit));
        Δ(
          Stream.acquireReleaseExit(IO.unit, (_, exit) => ref.set(exit)).flatMap(() => Stream.failNow("boom")).either
            .runDrain.result,
        );
        const result = Δ(ref.get);
        return result.assert(fails(strictEqualTo("boom")));
      }),
    );
  });

  suite("catchJust", () => {
    test.io(
      "recovery from some errors",
      fromChunks([1, 2])
        .concat(Stream.failNow("Boom"))
        .catchJust((e) => (e === "Boom" ? Just(fromChunks([3, 4])) : Nothing()))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3, 4])),
    );

    test.io(
      "fails stream when partial function does not match",
      fromChunks([1, 2])
        .concat(Stream.failNow("Boom"))
        .catchJust((e) => (e === "Boomer" ? Just(fromChunks([3, 4])) : Nothing()))
        .runCollect.either.assertIO(isLeft(strictEqualTo("Boom"))),
    );
  });

  suite("catchJustCause", () => {
    test.io(
      "recovery from some errors",
      fromChunks([1, 2])
        .concat(Stream.failCauseNow(Cause.fail("Boom")))
        .catchJustCause((c) => (c.failureMaybe.value === "Boom" ? Just(fromChunks([3, 4])) : Nothing()))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3, 4])),
    );

    test.io(
      "halts stream when partial function does not match",
      fromChunks([1, 2])
        .concat(Stream.failNow("Boom"))
        .catchJustCause(() => Nothing<Stream<never, string, number>>())
        .runCollect.either.assertIO(isLeft(strictEqualTo("Boom"))),
    );
  });

  test.io(
    "either",
    fromChunks([1, 2, 3])
      .concat(Stream.failNow("Boom"))
      .either.runCollect.map((r) => r.toArray)
      .assertIO(deepEqualTo([Either.right(1), Either.right(2), Either.right(3), Either.left("Boom")])),
  );

  suite("ensuring", () => {
    test.io(
      "runs finalizers in order",
      Do((Δ) => {
        const log = Δ(Ref.make<string[]>([]));
        const s   = Stream.acquireRelease(
          log.update((xs) => ["Acquire", ...xs]),
          () => log.update((xs) => ["Release", ...xs]),
        )
          .flatMap(() => Stream.fromIO(log.update((xs) => ["Use", ...xs])))
          .ensuring(log.update((xs) => ["Ensuring", ...xs]));
        Δ(s.runDrain);
        const execution = Δ(log.get);
        return execution.assert(deepEqualTo(["Ensuring", "Release", "Use", "Acquire"]));
      }),
    );

    test.io(
      "ensuring with a finalizer that dies fails the stream",
      Do((Δ) => {
        const boom = new Error("boom");
        const exit = Δ(
          fromChunks([1])
            .ensuring(IO.haltNow(boom))
            .concat(fromChunks([2]))
            .map((n) => n + 1).runCollect.result,
        );
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "ensuring with a finalizer that dies fails the stream read through flatMap",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = fromChunks([1])
          .ensuring(IO.haltNow(boom))
          .concat(fromChunks([2]));
        const exit = Δ(upstream.flatMap((n) => Stream.succeedNow(n)).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "ensuring with a finalizer that dies fails the stream read through zip",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = fromChunks([1])
          .ensuring(IO.haltNow(boom))
          .concat(fromChunks([2]));
        const exit = Δ(upstream.zipWith(fromChunks([10, 20]), (a, b) => [a, b] as const).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "ensuring with a finalizer that dies fails the stream read through merge",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = fromChunks([1])
          .ensuring(IO.haltNow(boom))
          .concat(fromChunks([2]));
        const exit = Δ(upstream.merge(fromChunks([100])).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );

    test.io(
      "catchAllCause recovers from a finalizer that dies",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = fromChunks([1])
          .ensuring(IO.haltNow(boom))
          .concat(fromChunks([2]));
        const res = Δ(upstream.catchAllCause(() => fromChunks([3])).runCollect);
        return res.toArray.assert(deepEqualTo([1, 3]));
      }),
    );

    test.io(
      "a stream after a flatMap whose upstream finalizer dies doesn't run",
      Do((Δ) => {
        const boom     = new Error("boom");
        const upstream = fromChunks([1])
          .ensuring(IO.haltNow(boom))
          .concat(fromChunks([2]));
        const exit = Δ(upstream.flatMap((n) => Stream.succeedNow(n)).concat(fromChunks([5])).runCollect.result);
        return exit.assert(halts(strictEqualTo(boom)));
      }),
    );
  });

  suite("haltWhen", () => {
    test.io(
      "haltWhenFuture halts after the current element",
      Do((Δ) => {
        const interrupted = Δ(Ref.make(false));
        const latch       = Δ(Future.make<never, void>());
        const halt        = Δ(Future.make<never, unknown>());
        const fiber       = Δ(
          haltWhenFuture(Stream.fromIO(latch.await.onInterrupt(() => interrupted.set(true))), halt).runDrain.fork,
        );
        Δ(halt.succeed(undefined));
        Δ(latch.succeed(undefined));
        Δ(fiber.await);
        const result = Δ(interrupted.get);
        return result.assert(isFalse);
      }),
    );

    test.io(
      "haltWhenFuture propagates errors",
      Do((Δ) => {
        const halt = Δ(Future.make<string, any>());
        Δ(halt.fail("Fail"));
        const result = Δ(haltWhenFuture(Stream.succeedNow(1), halt).runDrain.either);
        return result.assert(isLeft(strictEqualTo("Fail")));
      }),
    );

    test.io(
      "haltWhen(IO) halts after the current element",
      Do((Δ) => {
        const interrupted = Δ(Ref.make(false));
        const latch       = Δ(Future.make<never, void>());
        const halt        = Δ(Future.make<never, unknown>());
        const fiber       = Δ(
          Stream.fromIO(latch.await.onInterrupt(() => interrupted.set(true))).haltWhen(halt.await).runDrain.fork,
        );
        Δ(halt.succeed(undefined));
        Δ(latch.succeed(undefined));
        Δ(fiber.await);
        const result = Δ(interrupted.get);
        return result.assert(isFalse);
      }),
    );

    test.io(
      "haltWhen(IO) propagates errors",
      Do((Δ) => {
        const halt = Δ(Future.make<string, any>());
        Δ(halt.fail("Fail"));
        const result = Δ(
          Stream.succeedNow(0).forever.haltWhen(halt.await).runDrain.either.provideEnvironment(Environment.empty),
        );
        return result.assert(isLeft(strictEqualTo("Fail")));
      }),
    );
  });

  suite("interruptWhen", () => {
    test.io(
      "interruptWhenFuture interrupts the current element",
      Do((Δ) => {
        const interrupted = Δ(Ref.make(false));
        const latch       = Δ(Future.make<never, void>());
        const halt        = Δ(Future.make<never, unknown>());
        const started     = Δ(Future.make<never, void>());
        const fiber       = Δ(
          interruptWhenFuture(
            Stream.fromIO(
              started
                .succeed(undefined)
                .zipRight(latch.await)
                .onInterrupt(() => interrupted.set(true)),
            ),
            halt,
          ).runDrain.fork,
        );
        Δ(started.await);
        Δ(halt.succeed(undefined));
        Δ(fiber.await);
        const result = Δ(interrupted.get);
        return result.assert(isTrue);
      }),
    );

    test.io(
      "interruptWhenFuture propagates errors",
      Do((Δ) => {
        const halt = Δ(Future.make<string, any>());
        Δ(halt.fail("Fail"));
        const result = Δ(interruptWhenFuture(Stream.fromIO<never, never, never>(IO.never), halt).runDrain.either);
        return result.assert(isLeft(strictEqualTo("Fail")));
      }),
    );

    test.io(
      "interruptWhen(IO) interrupts the current element",
      Do((Δ) => {
        const interrupted = Δ(Ref.make(false));
        const latch       = Δ(Future.make<never, void>());
        const halt        = Δ(Future.make<never, unknown>());
        const started     = Δ(Future.make<never, void>());
        const fiber       = Δ(
          Stream.fromIO(
            started
              .succeed(undefined)
              .zipRight(latch.await)
              .onInterrupt(() => interrupted.set(true)),
          ).interruptWhen(halt.await).runDrain.fork,
        );
        Δ(started.await);
        Δ(halt.succeed(undefined));
        Δ(fiber.await);
        const result = Δ(interrupted.get);
        return result.assert(isTrue);
      }),
    );

    test.io(
      "interruptWhen(IO) propagates errors",
      Do((Δ) => {
        const halt = Δ(Future.make<string, any>());
        Δ(halt.fail("Fail"));
        const result = Δ(Stream.fromIO<never, never, never>(IO.never).interruptWhen(halt.await).runDrain.either);
        return result.assert(isLeft(strictEqualTo("Fail")));
      }),
    );
  });

  suite("scoped", () => {
    test.io(
      "preserves failure of effect",
      Stream.scoped(IO.failNow("error")).runCollect.either.assertIO(isLeft(strictEqualTo("error"))),
    );

    test.io(
      "failure of inner finalizers does not affect outer finalizers",
      Do((Δ) => {
        const resource = (ref: Ref<string[]>, name: string) =>
          IO.acquireRelease(
            () => ref.update((xs) => [...xs, `Acquiring ${name}`]),
            () => ref.update((xs) => [...xs, `Releasing ${name}`]),
          );
        const badResource = (ref: Ref<string[]>, name: string) =>
          IO.acquireRelease(
            () => ref.update((xs) => [...xs, `Acquiring ${name}`]),
            () => IO.haltNow("Die"),
          );
        const ref    = Δ(Ref.make<string[]>([]));
        const stream = Stream.scoped(resource(ref, "A")).flatMap(() =>
          Stream.scoped(resource(ref, "B")).flatMap(() => Stream.scoped(badResource(ref, "C"))),
        );
        const exit  = Δ(stream.runDrain.result);
        const value = Δ(ref.get);
        return (
          exit.assert(halts(strictEqualTo("Die"))) &&
          value.assert(deepEqualTo(["Acquiring A", "Acquiring B", "Acquiring C", "Releasing B", "Releasing A"]))
        );
      }),
    );
  });

  suite("mapError / mapErrorCause", () => {
    test.io(
      "mapError",
      Stream.failNow("123")
        .mapError((s) => Number(s))
        .runCollect.either.assertIO(isLeft(strictEqualTo(123))),
    );

    test.io(
      "mapErrorCause",
      Stream.failCauseNow(Cause.fail("123"))
        .mapErrorCause((c) => c.map((s) => Number(s)))
        .runCollect.either.assertIO(isLeft(strictEqualTo(123))),
    );
  });

  suite("onError", () => {
    test.io(
      "runs the cleanup once with the failure of the stream, before the failure is handled",
      Do((Δ) => {
        const log = Δ(Ref.make<string[]>([]));
        Δ(
          fromChunks([1])
            .concat(Stream.failNow("Boom"))
            .onError((cause) => log.update((xs) => [...xs, `cleanup ${cause.failures.toArray.join(",")}`]))
            .catchAll((error) => Stream.execute(log.update((xs) => [...xs, `handler ${error}`]))).runDrain,
        );
        const result = Δ(log.get);
        return result.assert(deepEqualTo(["cleanup Boom", "handler Boom"]));
      }),
    );

    test.io(
      "runs the cleanup once when a later operator recovers from the failure",
      Do((Δ) => {
        const count  = Δ(Ref.make(0));
        const result = Δ(Stream.failNow("Boom").onError(() => count.update((n) => n + 1)).either.runCollect);
        const runs   = Δ(count.get);
        return result.toArray.assert(deepEqualTo([Either.left("Boom")])) && runs.assert(strictEqualTo(1));
      }),
    );

    test.io(
      "runs the cleanup once with the defect of the stream",
      Do((Δ) => {
        const defect = new Error("Boom");
        const causes = Δ(Ref.make<Cause<never>[]>([]));
        const exit   = Δ(
          fromChunks([1])
            .concat(Stream.haltNow(defect))
            .onError((cause) => causes.update((xs) => [...xs, cause])).runDrain.result,
        );
        const result = Δ(causes.get);
        return (
          result.map((c) => c.defects.toArray).assert(deepEqualTo([[defect]])) &&
          exit.assert(halts(strictEqualTo(defect)))
        );
      }),
    );

    test.io(
      "runs the cleanup once when the stream is interrupted while it is pulled",
      Do((Δ) => {
        const causes  = Δ(Ref.make<Cause<never>[]>([]));
        const started = Δ(Future.make<never, void>());
        const stream  = fromChunks([1]).concat(Stream.fromIO(started.succeed(undefined).zipRight(IO.never)));
        const fiber   = Δ(stream.onError((cause) => causes.update((xs) => [...xs, cause])).runDrain.fork);
        Δ(started.await);
        Δ(fiber.interrupt);
        const result = Δ(causes.get);
        return result.map((c) => c.isInterruptedOnly).assert(deepEqualTo([true]));
      }),
    );
  });

  suite("orElse*", () => {
    test.io(
      "orElse",
      fromChunks([1, 2, 3])
        .concat(Stream.failNow("Boom"))
        .orElse(fromChunks([4, 5, 6]))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2, 3, 4, 5, 6])),
    );

    test.io(
      "orElseEither",
      Stream.succeedNow(1)
        .concat(Stream.failNow("Boom"))
        .orElseEither(Stream.succeedNow(2))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([Either.left(1), Either.right(2)])),
    );

    test.io(
      "orElseFail",
      Stream.succeedNow(1)
        .concat(Stream.failNow("Boom"))
        .orElseFail("Boomer")
        .runCollect.either.assertIO(isLeft(strictEqualTo("Boomer"))),
    );

    test.io(
      "orElseOptional",
      orElseOptional(Stream.succeedNow(1).concat(Stream.failNow(Nothing<string>())), Stream.succeedNow(2))
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2])),
    );

    test.io(
      "orElseSucceed",
      Stream.succeedNow(1)
        .concat(Stream.failNow("Boom"))
        .orElseSucceed(2)
        .runCollect.map((r) => r.toArray)
        .assertIO(deepEqualTo([1, 2])),
    );
  });

  suite("runScoped", () => {
    test.io(
      "properly closes the resources",
      Do((Δ) => {
        const closed          = Δ(Ref.make(false));
        const res             = IO.acquireRelease(IO.succeedNow(1), () => closed.set(true));
        const stream          = Stream.scoped(res).flatMap((a) => fromChunks([a, a, a]));
        const [result, state] = Δ(
          IO.scoped(stream.runScoped(Sink.collectAll()).flatMap((r) => closed.get.map((s) => [r, s] as const))),
        );
        const finalState = Δ(closed.get);
        return result.toArray.assert(deepEqualTo([1, 1, 1])) && state.assert(isFalse) && finalState.assert(isTrue);
      }),
    );
  });

  test.io(
    "tapError",
    Do((Δ) => {
      const ref = Δ(Ref.make(""));
      const res = Δ(
        fromChunks([1, 1])
          .concat(Stream.failNow("Ouch"))
          .tapError((err) => ref.update((s) => s + err)).runCollect.either,
      );
      const err = Δ(ref.get);
      return res.assert(isLeft(strictEqualTo("Ouch"))) && err.assert(strictEqualTo("Ouch"));
    }),
  );

  suite("buffering and concurrency", () => {
    suite("broadcast", () => {
      test.io(
        "Values",
        IO.scoped(
          range(0, 5)
            .broadcast(2, 12)
            .flatMap((streams) =>
              Do((Δ) => {
                const out1 = Δ(streams.unsafeGet(0).runCollect);
                const out2 = Δ(streams.unsafeGet(1).runCollect);
                return (
                  out1.toArray.assert(deepEqualTo([0, 1, 2, 3, 4])) && out2.toArray.assert(deepEqualTo([0, 1, 2, 3, 4]))
                );
              }),
            ),
        ).provideEnvironment(Environment.empty),
      );

      test.io(
        "Errors",
        IO.scoped(
          range(0, 1)
            .concat(Stream.failNow("Boom"))
            .broadcast(2, 12)
            .flatMap((streams) =>
              Do((Δ) => {
                const out1 = Δ(streams.unsafeGet(0).runCollect.either);
                const out2 = Δ(streams.unsafeGet(1).runCollect.either);
                return out1.assert(isLeft(strictEqualTo("Boom"))) && out2.assert(isLeft(strictEqualTo("Boom")));
              }),
            ),
        ).provideEnvironment(Environment.empty),
      );

      test.io(
        "BackPressure",
        IO.scoped(
          range(0, 5)
            .flatMap((n) => Stream.succeedNow(n))
            .broadcast(2, 2)
            .flatMap((streams) =>
              Do((Δ) => {
                const ref    = Δ(Ref.make<number[]>([]));
                const latch1 = Δ(Future.make<never, void>());
                const fib    = Δ(
                  streams
                    .unsafeGet(0)
                    .tap((i) => ref.update((xs) => [i, ...xs]).zipRight(i === 1 ? latch1.succeed(undefined) : IO.unit))
                    .runDrain.fork,
                );
                Δ(latch1.await);
                const snapshot1 = Δ(ref.get);
                Δ(streams.unsafeGet(1).runDrain);
                Δ(fib.await);
                const snapshot2 = Δ(ref.get);
                return snapshot1.assert(deepEqualTo([1, 0])) && snapshot2.assert(deepEqualTo([4, 3, 2, 1, 0]));
              }),
            ),
        ).provideEnvironment(Environment.empty),
      );

      test.io(
        "Unsubscribe",
        IO.scoped(
          range(0, 5)
            .broadcast(2, 2)
            .flatMap((streams) =>
              Do((Δ) => {
                Δ(IO.scoped(streams.unsafeGet(0).toPull.ignore));
                const out2 = Δ(streams.unsafeGet(1).runCollect);
                return out2.toArray.assert(deepEqualTo([0, 1, 2, 3, 4]));
              }),
            ),
        ).provideEnvironment(Environment.empty),
      );
    });

    suite("broadcastDynamic", () => {
      test.io(
        "Values",
        IO.scoped(
          Do((Δ) => {
            const stream      = range(0, 5);
            const broadcasted = Δ(stream.broadcastDynamic(12));
            const out1        = Δ(stream.runCollect);
            const out2        = Δ(broadcasted.runCollect);
            return (
              out1.toArray.assert(deepEqualTo([0, 1, 2, 3, 4])) && out2.toArray.assert(deepEqualTo([0, 1, 2, 3, 4]))
            );
          }),
        ).provideEnvironment(Environment.empty),
      );

      test.io(
        "Errors",
        IO.scoped(
          Do((Δ) => {
            const stream      = range(0, 1).concat(Stream.failNow("Boom"));
            const broadcasted = Δ(stream.broadcastDynamic(12));
            const out1        = Δ(stream.runCollect.either);
            const out2        = Δ(broadcasted.runCollect.either);
            return out1.assert(isLeft(strictEqualTo("Boom"))) && out2.assert(isLeft(strictEqualTo("Boom")));
          }),
        ).provideEnvironment(Environment.empty),
      );

      test.io(
        "Cleanup Resources",
        Do((Δ) => {
          const finalized = Δ(Ref.make(false));
          const stream    = range(0, 5).ensuring(finalized.set(true));
          Δ(
            IO.scoped(
              Do((Δ2) => {
                const broadcasted = Δ2(stream.broadcastDynamic(2));
                Δ2(broadcasted.runCollect);
              }),
            ).provideEnvironment(Environment.empty),
          );
          const cleaned = Δ(finalized.get);
          return cleaned.assert(isTrue);
        }),
      );
    });

    suite("buffer", () => {
      test.io(
        "maintains elements and ordering",
        tinyConcOf(tinyConcOf(genInt)).check((chunks) =>
          fromConcChunks(chunks)
            .buffer(2)
            .runCollect.map((r) => r.toArray)
            .assertIO(deepEqualTo(chunks.toArray.flatMap((c) => c.toArray))),
        ),
      );

      test.io(
        "buffer the Stream with Error",
        Do((Δ) => {
          const e    = new Error("boom");
          const exit = Δ(range(0, 10).concat(Stream.failNow(e)).buffer(2).runCollect.result);
          return exit.assert(fails(strictEqualTo(e)));
        }),
      );

      test.io(
        "fast producer progress independently",
        Do((Δ) => {
          const ref   = Δ(Ref.make<number[]>([]));
          const latch = Δ(Future.make<never, void>());
          const s     = range(1, 5)
            .tap((i) => ref.update((xs) => [...xs, i]).zipRight(i === 4 ? latch.succeed(undefined) : IO.unit))
            .buffer(2);
          const l1 = Δ(IO.scoped(s.take(2).runScoped(Sink.collectAll())));
          Δ(latch.await);
          const l2 = Δ(ref.get);
          return l1.toArray.assert(deepEqualTo([1, 2])) && l2.assert(deepEqualTo([1, 2, 3, 4]));
        }),
      );
    });

    suite("bufferChunks", () => {
      test.io(
        "maintains elements and ordering",
        tinyConcOf(tinyConcOf(genInt)).check((chunks) =>
          fromConcChunks(chunks)
            .bufferChunks(2)
            .runCollect.map((r) => r.toArray)
            .assertIO(deepEqualTo(chunks.toArray.flatMap((c) => c.toArray))),
        ),
      );

      test.io(
        "bufferChunks the Stream with Error",
        Do((Δ) => {
          const e    = new Error("boom");
          const exit = Δ(range(0, 10).concat(Stream.failNow(e)).bufferChunks(2).runCollect.result);
          return exit.assert(fails(strictEqualTo(e)));
        }),
      );

      test.io(
        "fast producer progress independently",
        Do((Δ) => {
          const ref   = Δ(Ref.make<number[]>([]));
          const latch = Δ(Future.make<never, void>());
          const s     = range(1, 5)
            .tap((i) => ref.update((xs) => [...xs, i]).zipRight(i === 4 ? latch.succeed(undefined) : IO.unit))
            .bufferChunks(2);
          const l1 = Δ(IO.scoped(s.take(2).runScoped(Sink.collectAll())));
          Δ(latch.await);
          const l2 = Δ(ref.get);
          return l1.toArray.assert(deepEqualTo([1, 2])) && l2.assert(deepEqualTo([1, 2, 3, 4]));
        }),
      );
    });

    suite("bufferUnbounded", () => {
      test.io(
        "buffer the Stream",
        Gen.small((n) => genInt.concN(n)).check((chunk) =>
          Stream.fromChunkNow(chunk)
            .bufferUnbounded.runCollect.map((r) => r.toArray)
            .assertIO(deepEqualTo(chunk.toArray)),
        ),
      );

      test.io(
        "buffer the Stream with Error",
        Do((Δ) => {
          const e    = new Error("boom");
          const exit = Δ(range(0, 10).concat(Stream.failNow(e)).bufferUnbounded.runCollect.result);
          return exit.assert(fails(strictEqualTo(e)));
        }),
      );
    });

    suite("distributedWithDynamic", () => {
      test.io(
        "ensures no race between subscription and stream end",
        IO.scoped(
          Stream.empty
            .distributedWithDynamic(1, () => IO.succeedNow(() => true))
            .flatMap((add) =>
              Do((Δ) => {
                const subscribe = Stream.unwrap(
                  add.map(([, queue]) =>
                    Stream.fromQueue(queue).collectWhile((e) =>
                      e.match(
                        () => Nothing<never>(),
                        (a) => Just(a),
                      ),
                    ),
                  ),
                );
                const onEnd = Δ(Future.make<never, void>());
                Δ(subscribe.ensuring(onEnd.succeed(undefined)).runDrain.fork);
                Δ(onEnd.await);
                Δ(subscribe.runDrain);
                return true.assert(isTrue);
              }),
            ),
        ),
      );
    });

    suite("fromQueue coordination", () => {
      test.io(
        "emits queued elements",
        assertWithChunkCoordination([Conc(1, 2)], (c) =>
          Do((Δ) => {
            const fiber = Δ(
              Stream.fromQueue(c.queue)
                .collectWhile((e) =>
                  e.match(
                    () => Nothing<Conc<number>>(),
                    (a) => Just(a),
                  ),
                )
                .flattenChunks.tap(() => c.proceed).runCollect.fork,
            );
            Δ(c.offer);
            const result = Δ(fiber.join);
            return result.toArray.assert(deepEqualTo([1, 2]));
          }),
        ),
      );
    });

    suite("toQueue", () => {
      test.io(
        "toQueue",
        Gen.intWith({ min: 0, max: 3 })
          .flatMap((n) => genInt.concN(n))
          .check((c) => {
            const s = Stream.fromChunkNow(c).flatMap((x) => Stream.succeedNow(x));
            return IO.scoped(
              s.toQueue(1000).flatMap((queue) =>
                Do((Δ) => {
                  const target = c.length + 1;
                  Δ(queue.size.repeatUntil((sz) => sz === target));
                  const all = Δ(queue.takeAll);
                  const exp = [...c.toArray.map((x) => Take.single(x)), Take.end];
                  return all.toArray.assert(deepEqualTo(exp));
                }),
              ),
            );
          }),
      );

      test.io(
        "toQueueUnbounded",
        Gen.intWith({ min: 0, max: 3 })
          .flatMap((n) => genInt.concN(n))
          .check((c) => {
            const s = Stream.fromChunkNow(c).flatMap((x) => Stream.succeedNow(x));
            return IO.scoped(
              s.toQueueUnbounded.flatMap((queue) =>
                Do((Δ) => {
                  const target = c.length + 1;
                  Δ(queue.size.repeatUntil((sz) => sz === target));
                  const all = Δ(queue.takeAll);
                  const exp = [...c.toArray.map((x) => Take.single(x)), Take.end];
                  return all.toArray.assert(deepEqualTo(exp));
                }),
              ),
            );
          }),
      );
    });

    suite("toQueueOfElements", () => {
      test.io(
        "propagates defects",
        IO.scoped(
          Do((Δ) => {
            const queue = Δ(Stream.haltNow(new Error("die")).toQueueOfElements(1));
            const exit  = Δ(queue.take);
            return exit.assert(halts(anything));
          }),
        ),
      );
    });

    suite("mergeHalt*", () => {
      test.io(
        "mergeHaltLeft terminates as soon as the first stream terminates",
        Do((Δ) => {
          const q1    = Δ(Queue.makeUnbounded<number>());
          const q2    = Δ(Queue.makeUnbounded<number>());
          const fiber = Δ(Stream.fromQueue(q1).mergeHaltLeft(Stream.fromQueue(q2)).runCollect.fork);
          Δ(q1.offer(1).zipRight(TestClock.adjust(1000)));
          Δ(q1.offer(2).zipRight(TestClock.adjust(1000)));
          Δ(q1.shutdown.zipRight(TestClock.adjust(1000)));
          Δ(q2.offer(3));
          const result = Δ(fiber.join);
          return result.toArray.assert(deepEqualTo([1, 2]));
        }),
      );

      test.io(
        "mergeHaltLeft interrupts pulling on finish",
        fromChunks([1, 2, 3])
          .mergeHaltLeft(Stream.fromIO(IO.sleep((5000).milliseconds).as(4)))
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([1, 2, 3])),
      );

      test.io(
        "mergeHaltEither terminates as soon as either stream terminates",
        Do((Δ) => {
          const q1    = Δ(Queue.makeUnbounded<number>());
          const q2    = Δ(Queue.makeUnbounded<number>());
          const fiber = Δ(Stream.fromQueue(q1).mergeHaltEither(Stream.fromQueue(q2)).runCollect.fork);
          Δ(q1.shutdown);
          Δ(TestClock.adjust(1000));
          Δ(q2.offer(1));
          const result = Δ(fiber.join);
          return result.length.assert(strictEqualTo(0));
        }),
      );

      test.io(
        "mergeWith equivalence with set union",
        streamOfInts.zip(streamOfInts).check(([s1, s2]) =>
          Do((Δ) => {
            const mergedStream = Δ(s1.merge(s2).runCollect.map((c) => new Set(c.toArray)).result);
            const mergedLists  = Δ(
              s1.runCollect.zipWith(s2.runCollect, (l, r) => new Set([...l.toArray, ...r.toArray])).result,
            );
            return !mergedStream.isSuccess() && !mergedLists.isSuccess()
              ? true.assert(isTrue)
              : mergedStream.isSuccess() && mergedLists.isSuccess()
                ? Array.from(mergedStream.value)
                    .sort((a, b) => a - b)
                    .assert(deepEqualTo(Array.from(mergedLists.value).sort((a, b) => a - b)))
                : false.assert(isTrue);
          }),
        ),
      );

      test.io(
        "mergeWith prioritizes failure",
        Stream.fromIO<never, never, never>(IO.never)
          .mergeWith(
            Stream.failNow("Ouch"),
            () => undefined,
            () => undefined,
          )
          .runCollect.either.assertIO(isLeft(strictEqualTo("Ouch"))),
      );
    });

    suite("mapIOConcurrently", () => {
      test.io(
        "order when n = 1",
        Do((Δ) => {
          const queue = Δ(Queue.makeUnbounded<number>());
          Δ(range(0, 9).mapIOConcurrently(1, (n) => queue.offer(n)).runDrain);
          const result = Δ(queue.takeAll);
          const arr    = result.toArray;
          return arr.assert(deepEqualTo([...arr].sort((a, b) => a - b)));
        }),
      );

      test.io(
        "interruption propagation",
        Do((Δ) => {
          const interrupted = Δ(Ref.make(false));
          const latch       = Δ(Future.make<never, void>());
          const fib         = Δ(
            Stream.succeedNow(undefined).mapIOConcurrently(1, () =>
              latch
                .succeed(undefined)
                .zipRight(IO.never)
                .onInterrupt(() => interrupted.set(true)),
            ).runDrain.fork,
          );
          Δ(latch.await);
          Δ(fib.interrupt);
          const result = Δ(interrupted.get);
          return result.assert(isTrue);
        }),
      );

      test.io(
        "guarantee ordering",
        Gen.intWith({ min: 1, max: 16 })
          .zip(tinyArrayOf(genInt))
          .check(([n, m]) =>
            Do((Δ) => {
              const seq = Δ(fromChunks(m).mapIO((x) => IO.succeedNow(x)).runCollect);
              const par = Δ(fromChunks(m).mapIOConcurrently(n, (x) => IO.succeedNow(x)).runCollect);
              return seq.toArray.assert(deepEqualTo(par.toArray));
            }),
          ),
      );
    });

    suite("mapIOConcurrentlyUnordered", () => {
      test.io(
        "interruption propagation",
        Do((Δ) => {
          const interrupted = Δ(Ref.make(false));
          const latch       = Δ(Future.make<never, void>());
          const fib         = Δ(
            Stream.succeedNow(undefined).mapIOConcurrentlyUnordered(1, () =>
              latch
                .succeed(undefined)
                .zipRight(IO.never)
                .onInterrupt(() => interrupted.set(true)),
            ).runDrain.fork,
          );
          Δ(latch.await);
          Δ(fib.interrupt);
          const result = Δ(interrupted.get);
          return result.assert(isTrue);
        }),
      );

      test.io(
        "mapping with failure is failure",
        range(0, 4)
          .mapIOConcurrentlyUnordered(4, () => IO.failNow("fail"))
          .runDrain.result.assertIO(fails(strictEqualTo("fail"))),
      );
    });
  });

  suite("clock-driven", () => {
    suite("aggregateAsync", () => {
      test.io(
        "simple example",
        fromChunks([1, 1, 1, 1])
          .aggregateAsync(Sink.foldUntil<number, number[]>([], 3, (acc, el) => [el, ...acc]))
          .runCollect.map((result) => {
            const arr = result.toArray;
            return arr.flat().assert(deepEqualTo([1, 1, 1, 1])) && arr.every((xs) => xs.length <= 3).assert(isTrue);
          }),
      );

      test.io(
        "error propagation 1",
        Do((Δ) => {
          const e    = new Error("Boom");
          const exit = Δ(fromChunks([1, 1, 1, 1]).aggregateAsync(Sink.haltNow(e)).runCollect.result);
          return exit.assert(halts(strictEqualTo(e)));
        }),
      );

      test.io(
        "error propagation 2",
        Do((Δ) => {
          const e    = new Error("Boom");
          const exit = Δ(
            fromChunks([1, 1]).aggregateAsync(Sink.foldLeftIO<never, never, number, number[]>([], () => IO.haltNow(e)))
              .runCollect.result,
          );
          return exit.assert(halts(strictEqualTo(e)));
        }),
      );

      test.io(
        "interruption propagation 1",
        Do((Δ) => {
          const latch     = Δ(Future.make<never, void>());
          const cancelled = Δ(Ref.make(false));
          const sink      = Sink.foldIO<never, never, number, number[]>(
            [],
            () => true,
            (acc, el) =>
              el === 1
                ? IO.succeedNow([el, ...acc])
                : latch
                    .succeed(undefined)
                    .zipRight(IO.never)
                    .onInterrupt(() => cancelled.set(true)),
          );
          const fiber = Δ(fromChunks([1, 1, 2]).aggregateAsync(sink).runCollect.fork);
          Δ(latch.await);
          Δ(fiber.interrupt);
          const result = Δ(cancelled.get);
          return result.assert(isTrue);
        }),
      );

      test.io(
        "interruption propagation 2",
        Do((Δ) => {
          const latch     = Δ(Future.make<never, void>());
          const cancelled = Δ(Ref.make(false));
          const sink      = Sink.fromIO<never, never, never>(() =>
            latch
              .succeed(undefined)
              .zipRight(IO.never)
              .onInterrupt(() => cancelled.set(true)),
          );
          const fiber = Δ(fromChunks([1, 1, 2]).aggregateAsync(sink).runCollect.fork);
          Δ(latch.await);
          Δ(fiber.interrupt);
          const result = Δ(cancelled.get);
          return result.assert(isTrue);
        }),
      );

      test.io(
        "leftover handling",
        Do((Δ) => {
          const data   = [1, 2, 2, 3, 2, 3];
          const result = Δ(
            fromChunks(data)
              .aggregateAsync(
                Sink.foldWeighted<number, number[]>(
                  [],
                  (_, x) => x,
                  4,
                  (acc, el) => [el, ...acc],
                ),
              )
              .map((xs) => [...xs].reverse()).runCollect,
          );
          return result.toArray.flat().assert(deepEqualTo(data));
        }),
      );

      test.io(
        "issue 6395",
        fromChunks([1, 2, 3])
          .aggregateAsync(Sink.collectAllN<number>(2))
          .runCollect.map((r) => r.map((c) => c.toArray).toArray)
          .assertIO(deepEqualTo([[1, 2], [3]])),
      );
    });

    suite("aggregateAsyncWithinEither", () => {
      test.io(
        "error propagation 1",
        Do((Δ) => {
          const e    = new Error("Boom");
          const exit = Δ(
            fromChunks([1, 1, 1, 1]).aggregateAsyncWithinEither(
              Sink.haltNow(e),
              Schedule.spaced((30 * 60 * 1000).milliseconds),
            ).runCollect.result,
          );
          return exit.assert(halts(strictEqualTo(e)));
        }),
      );

      test.io(
        "error propagation 2",
        Do((Δ) => {
          const e    = new Error("Boom");
          const exit = Δ(
            fromChunks([1, 1]).aggregateAsyncWithinEither(
              Sink.foldIO<never, never, number, number[]>(
                [],
                () => true,
                () => IO.haltNow(e),
              ),
              Schedule.spaced((30 * 60 * 1000).milliseconds),
            ).runCollect.result,
          );
          return exit.assert(halts(strictEqualTo(e)));
        }),
      );

      test.io(
        "interruption propagation 1",
        Do((Δ) => {
          const latch     = Δ(Future.make<never, void>());
          const cancelled = Δ(Ref.make(false));
          const sink      = Sink.foldIO<never, never, number, number[]>(
            [],
            () => true,
            (acc, el) =>
              el === 1
                ? IO.succeedNow([el, ...acc])
                : latch
                    .succeed(undefined)
                    .zipRight(IO.never)
                    .onInterrupt(() => cancelled.set(true)),
          );
          const fiber = Δ(
            fromChunks([1, 1, 2]).aggregateAsyncWithinEither(sink, Schedule.spaced((30 * 60 * 1000).milliseconds))
              .runCollect.fork,
          );
          Δ(latch.await);
          Δ(fiber.interrupt);
          const result = Δ(cancelled.get);
          return result.assert(isTrue);
        }),
      );

      test.io(
        "leftover handling",
        Do((Δ) => {
          const data = [1, 2, 2, 3, 2, 3];
          const f    = Δ(
            fromChunks(data)
              .aggregateAsyncWithinEither(
                Sink.foldWeighted<number, number[]>(
                  [],
                  (_, i) => i,
                  4,
                  (acc, el) => [el, ...acc],
                ).map((xs) => [...xs].reverse()),
                Schedule.spaced((100).milliseconds),
              )
              .filterMap((e) =>
                e.match(
                  () => Nothing<number[]>(),
                  (v) => Just(v),
                ),
              )
              .runCollect.map((r) => r.toArray.flat()).fork,
          );
          Δ(TestClock.adjust(31 * 60 * 1000));
          const result = Δ(f.join);
          return result.assert(deepEqualTo(data));
        }),
      );
    });

    suite("debounce", () => {
      test.io(
        "should drop earlier chunks within waitTime",
        assertWithChunkCoordination([Conc(1), Conc(3, 4), Conc(5), Conc(6, 7)], (c) => {
          const stream = Stream.fromQueue(c.queue)
            .collectWhile((e) =>
              e.match(
                () => Nothing<Conc<number>>(),
                (a) => Just(a),
              ),
            )
            .debounce((1000).milliseconds)
            .tap(() => c.proceed);
          return Do((Δ) => {
            const fiber = Δ(stream.runCollect.fork);
            Δ(c.offer.fork);
            Δ(IO.sleep((500).milliseconds).zipRight(c.offer).fork);
            Δ(IO.sleep((2000).milliseconds).zipRight(c.offer).fork);
            Δ(IO.sleep((2500).milliseconds).zipRight(c.offer).fork);
            Δ(TestClock.adjust(3500));
            const result = Δ(fiber.join);
            return result
              .map((ch) => ch.toArray)
              .toArray.assert(
                deepEqualTo([
                  [3, 4],
                  [6, 7],
                ]),
              );
          });
        }),
      );

      test.io(
        "should take latest chunk within waitTime",
        assertWithChunkCoordination([Conc(1, 2), Conc(3, 4), Conc(5, 6)], (c) => {
          const stream = Stream.fromQueue(c.queue)
            .collectWhile((e) =>
              e.match(
                () => Nothing<Conc<number>>(),
                (a) => Just(a),
              ),
            )
            .debounce((1000).milliseconds)
            .tap(() => c.proceed);
          return Do((Δ) => {
            const fiber = Δ(stream.runCollect.fork);
            Δ(c.offer.zipRight(c.offer).zipRight(c.offer));
            Δ(TestClock.adjust(1000));
            const result = Δ(fiber.join);
            return result.map((ch) => ch.toArray).toArray.assert(deepEqualTo([[5, 6]]));
          });
        }),
      );

      test.io(
        "should fail immediately",
        Stream.fromIO(IO.failNow(Nothing<string>()))
          .debounce(new Duration(Infinity))
          .runCollect.either.assertIO(isLeft(isNothing)),
      );

      test.io(
        "should work with empty streams",
        Stream.empty
          .debounce((5000).milliseconds)
          .runCollect.map((r) => r.length)
          .assertIO(strictEqualTo(0)),
      );

      test.io(
        "should pick last element from every chunk",
        Do((Δ) => {
          const fiber = Δ(fromChunks([1, 2, 3]).debounce((1000).milliseconds).runCollect.fork);
          Δ(TestClock.adjust(1000));
          const result = Δ(fiber.join);
          return result.toArray.assert(deepEqualTo([3]));
        }),
      );

      test.io(
        "should interrupt children fiber on stream interruption",
        Do((Δ) => {
          const ref   = Δ(Ref.make(false));
          const fiber = Δ(
            Stream.fromIO(IO.unit)
              .concat(Stream.fromIO(IO.never.onInterrupt(() => ref.set(true))))
              .debounce((800).milliseconds).runDrain.fork,
          );
          Δ(TestClock.adjust(60_000));
          Δ(fiber.interrupt);
          const value = Δ(ref.get);
          return value.assert(isTrue);
        }),
      );
    });

    suite("throttleEnforce", () => {
      test.io(
        "free elements",
        fromChunks([1, 2, 3, 4])
          .throttleEnforce(() => 0, 0, Number.POSITIVE_INFINITY)
          .runCollect.map((r) => r.toArray)
          .assertIO(deepEqualTo([1, 2, 3, 4])),
      );

      test.io(
        "no bandwidth",
        fromChunks([1, 2, 3, 4])
          .throttleEnforce(() => 1, 0, Number.POSITIVE_INFINITY)
          .runCollect.map((r) => r.length)
          .assertIO(strictEqualTo(0)),
      );
    });

    suite("zipWithLatest (TestClock)", () => {
      test.io(
        "combines the last element of the left side with each element of the right side when the left side is first",
        Do((Δ) => {
          const left  = fromChunks([1, 2]);
          const right = Stream.fromIO(IO.sleep((1000).milliseconds)).flatMap(() => fromChunks([10, 20]));
          const fiber = Δ(left.zipWithLatest(right, (a, b) => [a, b] as const).runCollect.fork);
          Δ(TestClock.adjust(1000));
          const result = Δ(fiber.join);
          return result.toArray.assert(
            deepEqualTo([
              [2, 10],
              [2, 20],
            ]),
          );
        }),
      );

      test.io(
        "combines each element of the left side with the last element of the right side when the right side is first",
        Do((Δ) => {
          const left  = Stream.fromIO(IO.sleep((1000).milliseconds)).flatMap(() => fromChunks([1, 2]));
          const right = fromChunks([10, 20]);
          const fiber = Δ(left.zipWithLatest(right, (a, b) => [a, b] as const).runCollect.fork);
          Δ(TestClock.adjust(1000));
          const result = Δ(fiber.join);
          return result.toArray.assert(
            deepEqualTo([
              [1, 20],
              [2, 20],
            ]),
          );
        }),
      );
    });
  });
});
