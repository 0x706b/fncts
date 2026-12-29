import type { Cause } from "@fncts/base/data/Cause";

import { IO } from "@fncts/io/IO";

/**
 * @@ type fncts.io.Push.Sink
 * @@ companion fncts.io.Push.SinkOps
 */
export interface Sink<R, in E, in A> {
  onSuccess(value: A): IO<R, never, void>;
  onFailure(cause: Cause<E>): IO<R, never, void>;
}

/**
 * @@ static fncts.io.Push.SinkOps __call
 * @@ static fncts.io.Push.SinkOps unsafeMake
 */
export function unsafeMakeSink<R, E, A>(
  onSuccess: (value: A) => IO<R, never, unknown>,
  onFailure: (cause: Cause<E>) => IO<R, never, unknown>,
): Sink<R, E, A> {
  return {
    onSuccess,
    onFailure,
  };
}

export class WithEarlyExit<R, E, A> implements Sink<R, E, A> {
  constructor(
    readonly onSuccess: (value: A) => IO<R, never, void>,
    readonly onFailure: (cause: Cause<E>) => IO<R, never, void>,
    readonly earlyExit: UIO<void>,
  ) {}
}

/**
 * @@ static fncts.io.Push.SinkOps withEarlyExit
 */
export function withEarlyExit<R, E, A, R1, B>(
  sink: Sink<R, E, A>,
  f: (sink: WithEarlyExit<R, E, A>) => IO<R1, E, B>,
): IO<R | R1, never, void> {
  return IO.uninterruptibleMask((restore) =>
    Do((Δ) => {
      const done = Δ(Future.make<never, void>());
      let exited = false;

      const earlyExit: UIO<void> = IO.defer(() => {
        if (exited) {
          return IO.unit;
        }
        exited = true;
        return done.succeed(undefined).asUnit;
      });

      const sinkWithEarlyExit = new WithEarlyExit<R, E, A>(
        (value) => IO.defer(() => (exited ? IO.unit : sink.onSuccess(value))),
        (cause) => IO.defer(() => (exited ? IO.unit : sink.onFailure(cause))),
        earlyExit,
      );

      const fiber = Δ(
        restore(
          f(sinkWithEarlyExit).matchCauseIO(
            (cause) => sinkWithEarlyExit.onFailure(cause) > earlyExit,
            () => earlyExit,
          ),
        ).fork,
      );

      Δ(restore(done.await).ensuring(fiber.interrupt));
    }),
  );
}

class MapSink<R, E, A, B> implements Sink<R, E, A> {
  constructor(
    readonly sink: Sink<R, E, B>,
    readonly f: (a: A) => B,
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E>): IO<R, never, unknown> {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: A) {
    return this.sink.onSuccess(this.f(value));
  }
}

class FilterSink<R, E, A> implements Sink<R, E, A> {
  constructor(
    readonly sink: Sink<R, E, A>,
    readonly predicate: Predicate<A>,
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E>) {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: A) {
    if (this.predicate(value)) {
      return this.sink.onSuccess(value);
    } else {
      return IO.unit;
    }
  }
}

class FilterMapSink<R, E, A, B> implements Sink<R, E, A> {
  constructor(
    readonly sink: Sink<R, E, B>,
    readonly f: (a: A) => Maybe<B>,
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E>) {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: A) {
    return this.f(value).match(
      () => IO.unit,
      (b) => this.sink.onSuccess(b),
    );
  }
}

class MapIOSink<R, E, A, R1, E1, B> implements Sink<R | R1, E1, B> {
  constructor(
    readonly sink: Sink<R, E | E1, A>,
    readonly f: (b: B) => IO<R1, E1, A>,
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E1>) {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: B) {
    return this.f(value).matchCauseIO(
      (cause) => this.sink.onFailure(cause),
      (a) => this.sink.onSuccess(a),
    );
  }
}

class FilterMapIOSink<R, E, A, R1, E1, B> implements Sink<R | R1, E1, B> {
  constructor(
    readonly sink: Sink<R, E | E1, A>,
    readonly f: (b: B) => IO<R1, E1, Maybe<A>>,
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E1>) {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: B) {
    return this.f(value).matchCauseIO(
      (cause) => this.sink.onFailure(cause),
      (ma) =>
        ma.match(
          () => IO.unit,
          (a) => this.sink.onSuccess(a),
        ),
    );
  }
}

class FilterIOSink<R, E, A> implements Sink<R, E, A> {
  constructor(
    readonly sink: Sink<R, E, A>,
    readonly f: (a: A) => IO<R, E, boolean>,
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E>) {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: A) {
    return this.f(value).matchCauseIO(
      (cause) => this.sink.onFailure(cause),
      (b) => {
        if (b) {
          return this.sink.onSuccess(value);
        } else {
          return IO.unit;
        }
      },
    );
  }
}

class TapIOSink<R, E, A, R1, E1> implements Sink<R | R1, E, A> {
  constructor(
    readonly sink: Sink<R, E | E1, A>,
    readonly f: (a: A) => IO<R1, E1, unknown>,
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E>) {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: A) {
    return this.f(value).matchCauseIO(
      (cause) => this.sink.onFailure(cause),
      () => this.sink.onSuccess(value),
    );
  }
}

class LoopSink<R, E, A, B, C> implements Sink<R, E, A> {
  constructor(
    readonly sink: Sink<R, E, C>,
    private seed: B,
    readonly f: (acc: B, a: A) => readonly [C, B],
  ) {
    this.onFailure = this.onFailure.bind(this);
    this.onSuccess = this.onSuccess.bind(this);
  }

  onFailure(cause: Cause<E>) {
    return this.sink.onFailure(cause);
  }

  onSuccess(value: A) {
    const [c, acc] = this.f(this.seed, value);
    this.seed      = acc;
    return this.sink.onSuccess(c);
  }
}

// class LoopCause<R, E, A, B, C> extends UnsafeSink<R, E, A> {}
