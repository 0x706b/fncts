import type { AnyBenchmarkCase, BenchmarkParams } from "./runner.js";
import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";

import "@fncts/io/Channel/api/mapOutConcurrentIO";
import "@fncts/io/Channel/api/mergeAllWith";
import "@fncts/io/Channel/api/mergeWith";
import "@fncts/io/Channel/api/runCollect";
import "@fncts/io/Channel/api/toPull";

import { MergeDecision } from "@fncts/io/Channel/internal/MergeDecision";
import { makeSingleProducerAsyncInput } from "@fncts/io/Channel/internal/SingleProducerAsyncInput";
import { unsafeRunPromise } from "@fncts/io/IO/runtime";
import { deepStrictEqual } from "node:assert";

import { defineCase } from "./runner.js";

const size         = 256;
const input        = Object.freeze(Array.from({ length: size }, (_, i) => i));
const sequential   = { group: "sequential", size };
const concurrent   = { group: "concurrent", size };
const halves       = [input.filter((n) => n % 2 === 0), input.filter((n) => n % 2 === 1)];
const batches      = Array.from({ length: 32 }, (_, i) => input.slice(i * 8, i * 8 + 8));
const doubled      = input.map((n) => 2 * n);
const cleanupOrder = input.slice(0, 64);

function source() {
  return Channel.writeAll(input).as(size);
}

function collect(
  name: string,
  params: BenchmarkParams,
  make: () => Channel<never, unknown, unknown, unknown, never, number, unknown>,
  expected: ReadonlyArray<number>,
  terminal: unknown,
  sourceOf?: (n: number) => number,
) {
  return defineCase({
    name,
    params,
    run: () => unsafeRunPromise(make().runCollect),
    check([outputs, done]) {
      deepStrictEqual(done, terminal);
      const values = outputs.toArray;
      if (sourceOf) {
        // Stable sorting groups sources without changing their internal order.
        const bySource = (a: number, b: number) => sourceOf(a) - sourceOf(b);
        deepStrictEqual([...values].sort(bySource), [...expected].sort(bySource));
      } else {
        deepStrictEqual(values, expected);
      }
    },
  });
}

function pipe(depth: number) {
  return collect(
    `pipe-${depth}`,
    { ...sequential, depth },
    () => {
      let channel = source();
      for (let i = 0; i < depth; i++) {
        channel = channel.pipeTo(Channel.id<never, number, number>());
      }
      return channel;
    },
    input,
    size,
  );
}

const pull = defineCase({
  name: "pull",
  params: sequential,
  run() {
    const values: number[] = [];
    return unsafeRunPromise(
      IO.scoped(
        source().toPull.flatMap((next) => {
          function loop(): UIO<number> {
            return next.flatMap((result) =>
              result.match(
                (done) => IO.succeedNow(done),
                (value) => {
                  values.push(value);
                  return loop();
                },
              ),
            );
          }
          return loop().map((done) => ({ values, done }));
        }),
      ),
    );
  },
  check(result) {
    deepStrictEqual(result, { values: input, done: size });
  },
});

const finalizers = defineCase({
  name: "finalizers",
  params: { ...sequential, depth: 64 },
  async run() {
    const trace: number[] = [];
    let channel           = source();
    for (let i = 0; i < 64; i++) {
      channel = channel.ensuring(IO.succeed(() => trace.push(i)));
    }
    const [outputs, done] = await unsafeRunPromise(channel.runCollect);
    return { outputs, done, trace };
  },
  check({ outputs, done, trace }) {
    deepStrictEqual(outputs.toArray, input);
    deepStrictEqual(done, size);
    deepStrictEqual(trace, cleanupOrder);
  },
});

const handoff = defineCase({
  name: "handoff",
  params: { ...concurrent, producers: 1, consumers: 1 },
  run() {
    return unsafeRunPromise(
      makeSingleProducerAsyncInput<never, number, number>().flatMap((bridge) => {
        const values: number[] = [];
        const producer         = IO.foreachDiscard(input, (n) => bridge.emit(n)) > bridge.done(size);
        function consume(): UIO<number> {
          return bridge.takeWith<UIO<number>>(
            (cause) => IO.failCauseNow(cause),
            (n) => {
              values.push(n);
              return consume();
            },
            (done) => IO.succeedNow(done),
          ).flatten;
        }
        return producer.fork.flatMap((fiber) => consume().flatMap((done) => fiber.join.as({ values, done })));
      }),
    );
  },
  check(result) {
    deepStrictEqual(result, { values: input, done: size });
  },
});

function mapping(suspend: boolean) {
  return collect(
    suspend ? "map-suspend" : "map-now",
    { ...concurrent, concurrency: 4, bufferSize: 4, suspend },
    () => source().mapOutConcurrentIO(4, (n) => (suspend ? IO.yieldNow.as(2 * n) : IO.succeedNow(2 * n))),
    doubled,
    size,
  );
}

export const channelCases: ReadonlyArray<AnyBenchmarkCase> = [
  pipe(1),
  pipe(32),
  pull,
  collect(
    "concat",
    sequential,
    () => source().concatMap((n) => Channel.writeNow(n * 2) > Channel.writeNow(n * 2 + 1)),
    Array.from({ length: size * 2 }, (_, i) => i),
    undefined,
  ),
  finalizers,
  handoff,
  collect(
    "merge-two",
    { ...concurrent, concurrency: 2 },
    () =>
      Channel.writeAll(halves[0])
        .as("even")
        .mergeWith(
          Channel.writeAll(halves[1]).as("odd"),
          (left) => MergeDecision.Await((right) => IO.fromExitNow(left.zip(right))),
          (right) => MergeDecision.Await((left) => IO.fromExitNow(left.zip(right))),
        ),
    input,
    ["even", "odd"],
    (n) => n % 2,
  ),
  collect(
    "merge-bounded",
    { ...concurrent, concurrency: 4, bufferSize: 8, children: 32, strategy: "BackPressure" },
    () =>
      Channel.writeAll(batches.map((batch) => Channel.writeAll(batch).as(1)))
        .as(0)
        .mergeAllWith(4, (a, b) => a + b, 8, "BackPressure"),
    input,
    32,
    (n) => Math.floor(n / 8),
  ),
  mapping(false),
  mapping(true),
];
