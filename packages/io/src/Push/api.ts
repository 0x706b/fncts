import type { MergeStrategy } from "./MergeStrategy.js";

import { IO, IOTag } from "@fncts/io/IO";
import { Push, PushPrimitive, PushTag } from "@fncts/io/Push/definition";
import { FlattenStrategy } from "@fncts/io/Push/FlattenStrategy";
import { SyncProducer } from "@fncts/io/Push/Producer/SyncProducer";
import { Sink } from "@fncts/io/Push/Sink";
import { Scope } from "@fncts/io/Scope";

import { FromIO, FromScheduled, type IOProducer, Scheduled } from "./Producer/IOProducer.js";

/**
 * @@ static fncts.io.PushOps bracketExit
 */
export function bracketExit<R, E, A, R1, E1, B, R2, E2, C>(
  acquire: IO<R, E, A>,
  use: (a: A) => Push<R1, E1, B>,
  release: (a: A, exit: Exit<unknown, unknown>) => IO<R2, E2, C>,
): Push<R | R1 | R2, E | E1 | E2, B> {
  return new BracketExit(acquire, use, release);
}

class BracketExit<R, E, A, R1, E1, B, R2, E2, C> extends Push<R | R1 | R2, E | E1 | E2, B> {
  constructor(
    readonly acquire: IO<R, E, A>,
    readonly use: (a: A) => Push<R1, E1, B>,
    readonly release: (a: A, exit: Exit<unknown, unknown>) => IO<R2, E2, C>,
  ) {
    super();
  }

  run<R3>(sink: Push.Sink<R3, E | E1 | E2, B>): IO<R | R1 | R2 | R3, never, void> {
    return IO.bracketExit(
      this.acquire,
      (a) => this.use(a).run(sink),
      (a, exit) => this.release(a, exit).catchAllCause(sink.onFailure),
    ).catchAllCause(sink.onFailure);
  }
}

/**
 * @@ static fncts.io.PushOps defer
 */
export function defer<R, E, A>(self: Lazy<Push<R, E, A>>): Push<R, E, A> {
  return new Defer(self);
}

class CombineLatest<R, E, A> extends Push<R | Scope, E, ReadonlyArray<A>> {
  private static UNSET = Symbol();

  constructor(readonly streams: Iterable<Push<R, E, A>>) {
    super();
  }

  run<R1>(sink: Sink<R1, E, readonly A[]>): IO<Scope | R | R1, never, void> {
    return FlattenStrategy.Unbounded.withFork(
      (fork) =>
        Do((Δ) => {
          const size          = this.streams.size;
          const latch         = Δ(CountdownLatch(size));
          const ref: Array<A> = Array(size).fill(CombineLatest.UNSET, 0, size);
          const emitIfReady   = IO.defer(sink.onSuccess(ref.slice())).whenIO(latch.isOpen);

          Δ(
            IO.foreach(this.streams.zipWithIndex, ([i, stream]) =>
              fork(
                stream.run(
                  Sink.unsafeMake(
                    (value) =>
                      IO.defer(() => {
                        const indexEmpty = ref[i] === CombineLatest.UNSET;

                        ref[i] = value;

                        if (indexEmpty) {
                          return latch.countDown;
                        } else {
                          return IO.unit;
                        }
                      }) > emitIfReady,
                    (cause) => sink.onFailure(cause),
                  ),
                ),
              ),
            ),
          );
        }),
      ExecutionStrategy.concurrent,
    );
  }
}

/**
 * @@ static fncts.io.PushOps combineLatest
 */
export function combineLatest<A extends ReadonlyArray<Push<any, any, any>>>(
  streams: [...A],
): Push<Push.EnvironmentOf<A[number]> | Scope, Push.ErrorOf<A[number]>, { [K in keyof A]: Push.ValueOf<A[K]> }>;
export function combineLatest<R, E, A>(streams: Iterable<Push<R, E, A>>): Push<R | Scope, E, ReadonlyArray<A>>;
export function combineLatest<R, E, A>(streams: Iterable<Push<R, E, A>>): Push<R | Scope, E, ReadonlyArray<A>> {
  return new CombineLatest(streams);
}

class ContramapEnvironment<R, E, A, R1> extends Push<R1, E, A> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly f: (r: Environment<R1>) => Environment<R>,
  ) {
    super();
  }

  run<R2>(sink: Sink<R2, E, A>): IO<R1 | R2, never, void> {
    return this.self.run(sink).contramapEnvironment(this.f);
  }
}

/**
 * @@ fluent fncts.io.Push contramapEnvironment
 */
export function contramapEnvironment<E, A, R, R1>(
  self: Push<R, E, A>,
  f: (r: Environment<R1>) => Environment<R>,
): Push<R1, E, A> {
  return new ContramapEnvironment(self, f);
}

class Defer<R, E, A> extends Push<R, E, A> {
  constructor(readonly self: Lazy<Push<R, E, A>>) {
    super();
  }
  run<R1>(sink: Sink<R1, E, A>): IO<R | R1, never, void> {
    return IO.defer(this.self().run(sink));
  }
}

/**
 * @@ static fncts.io.PushOps failCause
 */
export function failCause<E>(cause: Lazy<Cause<E>>): Push<never, E, never> {
  const op = new PushPrimitive(PushTag.FailCause) as any;
  op.i0    = cause;
  return op;
}

/**
 * @@ static fncts.io.PushOps failCauseNow
 */
export function failCauseNow<E>(cause: Cause<E>): Push<never, E, never> {
  const op = new PushPrimitive(PushTag.FailCause) as any;
  op.i0    = () => cause;
  return op;
}

/**
 * @@ static fncts.io.PushOps failNow
 */
export function failNow<E>(error: E): Push<never, E, never> {
  return Push.failCauseNow(Cause.fail(error));
}

class Filter<R, E, A, B extends A = A> extends Push<R, E, B> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly p: Predicate<A>,
  ) {
    super();
  }
  run<R1>(sink: Sink<R1, E, B>): IO<R | R1, never, void> {
    return this.self.run(
      Sink.unsafeMake(
        (value) => {
          if (this.p(value)) {
            return sink.onSuccess(value as B);
          } else {
            return IO.unit;
          }
        },
        (cause) => sink.onFailure(cause),
      ),
    );
  }
}

/**
 * @@ fluent fncts.io.Push filter
 */
export function filter<R, E, A, B extends A>(self: Push<R, E, A>, p: Refinement<A, B>): Push<R, E, B>;
export function filter<R, E, A>(self: Push<R, E, A>, p: Predicate<A>): Push<R, E, A>;
export function filter<R, E, A>(self: Push<R, E, A>, p: Predicate<A>): Push<R, E, A> {
  return new Filter(self, p);
}
class FilterMap<R, E, A, B> extends Push<R, E, B> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly f: (value: A) => Maybe<B>,
  ) {
    super();
  }
  run<R1>(sink: Sink<R1, E, B>): IO<R | R1, never, void> {
    return this.self.run(
      Sink.unsafeMake(
        (value) =>
          this.f(value).match(
            () => IO.unit,
            (b) => sink.onSuccess(b),
          ),
        (cause) => sink.onFailure(cause),
      ),
    );
  }
}

/**
 * @@ fluent fncts.io.Push filterMap
 */
export function filterMap<R, E, A, B>(self: Push<R, E, A>, f: (value: A) => Maybe<B>): Push<R, E, B> {
  return new FilterMap(self, f);
}

/**
 * @@ fluent fncts.io.Push flatMap
 */
export function flatMap<R, E, A, R1, E1, B>(
  self: Push<R, E, A>,
  f: (a: A) => Push<R1, E1, B>,
): Push<R | R1, E | E1, B> {
  const op = new PushPrimitive(PushTag.OnSuccess);
  op.i0    = self;
  op.i1    = f;
  return op;
}

/**
 * @@ fluent fncts.io.Push flatMapUnbounded
 */
export function flatMapUnbounded<R, E, A, R1, E1, B>(
  self: Push<R, E, A>,
  f: (a: A) => Push<R1, E1, B>,
): Push<R | R1 | Scope, E | E1, B> {
  return self.flatMapWithStrategy(f, FlattenStrategy.Unbounded, ExecutionStrategy.concurrent);
}

/**
 * @@ fluent fncts.io.Push flatMapWithStrategy
 */
export function flatMapWithStrategy<R, E, A, R1, E1, B>(
  self: Push<R, E, A>,
  f: (a: A) => Push<R1, E1, B>,
  flattenStrategy: FlattenStrategy,
  executionStrategy: ExecutionStrategy,
): Push<R | R1 | Scope, E | E1, B> {
  const op = new PushPrimitive(PushTag.OnSuccessWithStrategy);
  op.i0    = self;
  op.i1    = f;
  op.i2    = flattenStrategy;
  op.i3    = executionStrategy;
  return op;
}

/**
 * @@ static fncts.io.PushOps fromArray
 */
export function fromArray<A extends ReadonlyArray<any>>(array: A): Push<never, never, A[number]> {
  return Push.fromSyncProducer(SyncProducer.fromArray(array));
}
/**
 * @@ static fncts.io.PushOps fromIO
 */
export function fromIO<R, E, A>(io: IO<R, E, A>): Push<R, E, A> {
  const concrete = IO.concrete(io);
  switch (concrete._ioOpCode) {
    case IOTag.SucceedNow: {
      return Push.succeedNow(concrete.i0);
    }
    case IOTag.Fail: {
      return Push.failCause<any>(concrete.i0);
    }
    case IOTag.Sync: {
      return Push.fromSyncProducer(SyncProducer.fromSync(concrete.i0));
    }
    default: {
      return Push.fromIOProducer(new FromIO(io));
    }
  }
}
/**
 * @@ static fncts.io.PushOps fromIOProducer
 */
export function fromIOProducer<R, E, A>(producer: IOProducer<R, E, A>): Push<R, E, A> {
  const op = new PushPrimitive(PushTag.ProducerIO);
  op.i0    = producer;
  return op;
}

/**
 * @@ static fncts.io.PushOps fromIterable
 */
export function fromIterable<A>(iterable: Iterable<A>): Push<never, never, A> {
  return Push.fromSyncProducer(SyncProducer.fromIterable(iterable));
}

/**
 * @@ static fncts.io.PushOps fromScheduled
 */
export function fromScheduled<R, E, I, R1, O>(io: IO<R, E, I>, schedule: Schedule<R1, I, O>): Push<R | R1, E, O> {
  return Push.fromIOProducer(new FromScheduled(io, schedule));
}

/**
 * @@ static fncts.io.PushOps fromSyncProducer
 */
export function fromSyncProducer<A>(producer: SyncProducer<A>): Push<never, never, A> {
  const op = new PushPrimitive(PushTag.ProducerSync) as any;
  op.i0    = producer;
  return op;
}

/**
 * @@ static fncts.io.PushOps haltNow
 */
export function haltNow(error: unknown): Push<never, never, never> {
  return Push.failCauseNow(Cause.halt(error));
}

/**
 * @@ static fncts.io.PushOps __call
 */
export function makePush<R, E, A>(
  run: <R1>(sink: Push.Sink<R1, E, A>) => IO<R | R1, never, unknown>,
): Push<R, E, A> {
  const op = new PushPrimitive(PushTag.FromPush) as any;
  op.i0    = run;
  return op;
}

class Map<R, E, A, B> extends Push<R, E, B> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly f: (a: A) => B,
  ) {
    super();
  }
  run<R1>(sink: Sink<R1, E, B>): IO<R | R1, never, void> {
    return this.self.run(
      Sink.unsafeMake(
        (value) => sink.onSuccess(this.f(value)),
        (cause) => sink.onFailure(cause),
      ),
    );
  }
}

/**
 * @@ fluent fncts.io.Push map
 */
export function map<R, E, A, B>(self: Push<R, E, A>, f: (a: A) => B): Push<R, E, B> {
  return new Map(self, f);
}

class MapAccum<R, E, A, S, B> extends Push<R, E, B> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly seed: S,
    readonly f: (acc: S, a: A) => readonly [S, B],
  ) {
    super();
  }

  run<R1>(sink: Sink<R1, E, B>): IO<R | R1, never, void> {
    return IO.defer(() => {
      let acc = this.seed;
      return this.self.run(
        Sink.unsafeMake(
          (value) => {
            const [s, b] = this.f(acc, value);
            acc          = s;
            return sink.onSuccess(b);
          },
          (cause) => sink.onFailure(cause),
        ),
      );
    });
  }
}

/**
 * @@ fluent fncts.io.Push mapAccum
 */
export function mapAccum<R, E, A, S, B>(
  self: Push<R, E, A>,
  seed: S,
  f: (acc: S, a: A) => readonly [S, B],
): Push<R, E, B> {
  return new MapAccum(self, seed, f);
}

class MapIO<R, E, A, R1, E1, B> extends Push<R | R1, E | E1, B> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly f: (a: A) => IO<R1, E1, B>,
  ) {
    super();
  }

  run<R2>(sink: Sink<R2, E | E1, B>): IO<R | R1 | R2, never, void> {
    return this.self.run(
      Sink.unsafeMake(
        (value) => this.f(value).matchCauseIO(sink.onFailure, sink.onSuccess),
        (cause) => sink.onFailure(cause),
      ),
    );
  }
}

/**
 * @@ fluent fncts.io.Push mapIO
 */
export function mapIO<R, E, A, R1, E1, B>(self: Push<R, E, A>, f: (a: A) => IO<R1, E1, B>): Push<R | R1, E | E1, B> {
  return new MapIO(self, f);
}

/**
 * @@ fluent fncts.io.Push mapIOWithStrategy
 */
export function mapIOWithStrategy<R, E, A, R1, E1, B>(
  self: Push<R, E, A>,
  f: (a: A) => IO<R1, E1, B>,
  flattenStrategy: FlattenStrategy,
  executionStrategy: ExecutionStrategy,
): Push<R | R1 | Scope, E | E1, B> {
  return self.flatMapWithStrategy((a) => Push.fromIO(f(a)), flattenStrategy, executionStrategy);
}

class MergeWithStrategy<Ps extends ReadonlyArray<Push<any, any, any>>> extends Push<
  Push.EnvironmentOf<Ps[number]>,
  Push.ErrorOf<Ps[number]>,
  Push.ValueOf<Ps[number]>
> {
  constructor(
    readonly ps: Ps,
    readonly mergeStrategy: MergeStrategy,
  ) {
    super();
  }

  run<R1>(
    sink: Sink<R1, Push.ErrorOf<Ps[number]>, Push.ValueOf<Ps[number]>>,
  ): IO<Push.EnvironmentOf<Ps[number]> | R1, never, void> {
    return this.mergeStrategy.runMerge(this.ps, sink);
  }
}

/**
 * @@ static fncts.io.PushOps mergeWithStrategy
 */
export function mergeWithStrategy<Ps extends ReadonlyArray<Push<any, any, any>>>(
  streams: Ps,
  mergeStrategy: MergeStrategy,
): Push<Push.EnvironmentOf<Ps[number]>, Push.ErrorOf<Ps[number]>, Push.ValueOf<Ps[number]>> {
  return new MergeWithStrategy(streams, mergeStrategy);
}

/**
 * @@ fluent fncts.io.Push observe
 */
export function observe<R, E, A, R1, E1>(
  self: Push<R, E, A>,
  f: (a: A) => IO<R1, E1, unknown>,
): IO<R | R1, E | E1, void> {
  return IO.uninterruptibleMask((restore) =>
    Do((Δ) => {
      const done   = Δ(Future.make<E | E1, void>());
      let finished = false;

      const onFailure = (cause: Cause<E | E1>): UIO<void> =>
        IO.defer(() => {
          if (finished) {
            return IO.unit;
          }
          finished = true;
          return done.failCause(cause).asUnit;
        });

      const onSuccess = (value: A): IO<R1, never, void> =>
        IO.defer(() => {
          if (finished) {
            return IO.unit;
          }
          return f(value).catchAllCause(onFailure).asUnit;
        });

      const fiber = Δ(
        restore(
          self.run(Sink.unsafeMake(onSuccess, onFailure)).matchCauseIO(onFailure, () =>
            IO.defer(() => {
              if (finished) {
                return IO.unit;
              }
              finished = true;
              return done.succeed(undefined).asUnit;
            }),
          ),
        ).fork,
      );

      Δ(restore(done.await).ensuring(fiber.interrupt));
    }),
  );
}

class OrElseCause<R, E, A, R1, E1, B> extends Push<R | R1, E1, A | B> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly that: (cause: Cause<E>) => Push<R1, E1, B>,
  ) {
    super();
  }
  run<R2>(sink: Sink<R2, E1, A | B>): IO<R | R1 | R2, never, void> {
    return this.self.run(Sink.unsafeMake(sink.onSuccess, (cause) => this.that(cause).run(sink)));
  }
}

/**
 * @@ fluent fncts.io.Push orElseCause
 */
export function orElseCause<R, A, E, R1, E1, B>(
  self: Push<R, E, A>,
  that: (cause: Cause<E>) => Push<R1, E1, B>,
): Push<R | R1, E1, A | B> {
  return new OrElseCause(self, that);
}

/**
 * @@ fluent fncts.io.Push provideEnvironment
 */
export function provideEnvironment<E, A, R>(self: Push<R, E, A>, environment: Environment<R>): Push<never, E, A> {
  return self.provideSomeEnvironment(environment);
}

class ProvideLayer<R, E, A, R1, E1, R2> extends Push<Exclude<R, R2> | R1, E | E1, A> {
  constructor(
    readonly self: Push<R, E, A>,
    readonly layer: Layer<R1, E1, R2>,
  ) {
    super();
  }
  run<R3>(sink: Sink<R3, E | E1, A>): IO<R1 | Exclude<R, R2> | R3, never, void> {
    return IO.bracketExit(
      Scope.make,
      (scope) =>
        this.layer
          .build(scope)
          .matchCauseIO(sink.onFailure, (environment) => this.self.run(sink).provideSomeEnvironment(environment)),
      (scope, exit) => scope.close(exit),
    );
  }
}

/**
 * @@ fluent fncts.io.Push provideLayer
 */
export function provideLayer<R, E, A, R1, E1, R2>(
  self: Push<R, E, A>,
  layer: Layer<R1, E1, R2>,
): Push<Exclude<R, R2> | R1, E | E1, A> {
  return new ProvideLayer(self, layer);
}

/**
 * @@ fluent fncts.io.Push provideSomeEnvironment
 */
export function provideSomeEnvironment<R, E, A, R1>(
  self: Push<R, E, A>,
  environment: Environment<R1>,
): Push<Exclude<R, R1>, E, A> {
  return self.contramapEnvironment((r) => r.union(environment));
}

/**
 * @@ static fncts.io.PushOps schedule
 */
export function schedule<R, E, A, R1, O>(io: IO<R, E, A>, schedule: Schedule<R1, unknown, O>): Push<R | R1, E, A> {
  return Push.fromIOProducer(new Scheduled(io, schedule));
}

/**
 * @@ static fncts.io.PushOps succeed
 */
export function succeed<A>(value: Lazy<A>): Push<never, never, A> {
  return Push.fromSyncProducer(SyncProducer.fromSync(value));
}

/**
 * @@ static fncts.io.PushOps succeedNow
 */
export function succeedNow<A>(value: A): Push<never, never, A> {
  return Push.fromSyncProducer(SyncProducer.Success(value));
}

/**
 * @@ fluent fncts.io.Push switchMap
 */
export function switchMap<R, E, A, R1, E1, B>(
  self: Push<R, E, A>,
  f: (a: A) => Push<R1, E1, B>,
  executionStrategy?: ExecutionStrategy,
): Push<R | R1 | Scope, E | E1, B> {
  return self.flatMapWithStrategy(f, FlattenStrategy.Switch, executionStrategy ?? ExecutionStrategy.sequential);
}

/**
 * @@ fluent fncts.io.Push transform
 */
export function transform<E, A, R, R1>(
  self: Push<R, E, A>,
  f: (io: IO<R, never, void>) => IO<R1, never, void>,
): Push<R | R1, E, A> {
  const op = new PushPrimitive(PushTag.Transform);
  op.i0    = self;
  op.i1    = f;
  return op;
}

class Unwrap<R, E, R1, E1, A> extends Push<R | R1, E | E1, A> {
  constructor(readonly io: IO<R, E, Push<R1, E1, A>>) {
    super();
  }
  run<R2>(sink: Sink<R2, E | E1, A>): IO<R | R1 | R2, never, void> {
    return this.io.matchCauseIO(
      (cause) => sink.onFailure(cause),
      (stream) => stream.run(sink),
    );
  }
}

/**
 * @@ static fncts.io.PushOps unwrap
 */
export function unwrap<R, E, R1, E1, A>(io: IO<R, E, Push<R1, E1, A>>): Push<R | R1, E | E1, A> {
  return new Unwrap(io);
}
