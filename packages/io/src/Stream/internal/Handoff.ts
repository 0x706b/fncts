import type { SinkEndReason } from "./SinkEndReason.js";

import { tuple } from "@fncts/base/data/function";

/**
 * @@ type fncts.io.Stream.Handoff
 * @@ companion fncts.io.Stream.HandoffOps
 */
export class Handoff<A> {
  constructor(readonly ref: Ref<State<A>>) {}
}

const enum HandoffStateTag {
  Empty,
  Full,
}

export interface Empty {
  readonly _tag: HandoffStateTag.Empty;
  readonly notifyConsumer: Future<never, void>;
}

export interface Full<A> {
  readonly _tag: HandoffStateTag.Full;
  readonly a: A;
  readonly notifyProducer: Future<never, void>;
}

export type State<A> = Empty | Full<A>;

/**
 * @@ static fncts.io.Stream.HandoffOps __call
 */
export function make<A>(): UIO<Handoff<A>> {
  return Future.make<never, void>()
    .flatMap((p) => Ref.make<State<A>>({ _tag: HandoffStateTag.Empty, notifyConsumer: p }))
    .map((refState) => new Handoff(refState));
}

/**
 * @@ fluent fncts.io.Stream.Handoff offer
 */
export function offer<A>(handoff: Handoff<A>, a: A): UIO<void> {
  return Future.make<never, void>().flatMap(
    (p) =>
      handoff.ref.modify((s) => {
        switch (s._tag) {
          case HandoffStateTag.Full:
            return tuple(s.notifyProducer.await.zipRight(handoff.offer(a)), s);
          case HandoffStateTag.Empty:
            return tuple(s.notifyConsumer.succeed(undefined).zipRight(p.await), {
              _tag: HandoffStateTag.Full,
              a,
              notifyProducer: p,
            });
        }
      }).flatten,
  );
}

/**
 * @@ getter fncts.io.Stream.Handoff take
 */
export function take<A>(handoff: Handoff<A>): UIO<A> {
  return Future.make<never, void>().flatMap(
    (p) =>
      handoff.ref.modify((s) => {
        switch (s._tag) {
          case HandoffStateTag.Full:
            return tuple(s.notifyProducer.succeed(undefined).as(s.a), {
              _tag: HandoffStateTag.Empty,
              notifyConsumer: p,
            });
          case HandoffStateTag.Empty:
            return tuple(s.notifyConsumer.await.zipRight(handoff.take), s);
        }
      }).flatten,
  );
}

/**
 * @@ getter fncts.io.Stream.Handoff poll
 */
export function poll<A>(handoff: Handoff<A>): UIO<Maybe<A>> {
  return Future.make<never, void>().flatMap(
    (p) =>
      handoff.ref.modify((s) => {
        switch (s._tag) {
          case HandoffStateTag.Full:
            return tuple(s.notifyProducer.succeed(undefined).as(Just(s.a)), {
              _tag: HandoffStateTag.Empty,
              notifyConsumer: p,
            });
          case HandoffStateTag.Empty:
            return tuple(IO.succeedNow(Nothing()), s);
        }
      }).flatten,
  );
}

const enum HandoffSignalTag {
  Emit,
  Halt,
  End,
}

export interface Emit<A> {
  readonly _tag: HandoffSignalTag.Emit;
  readonly els: Conc<A>;
}

export interface Halt<E> {
  readonly _tag: HandoffSignalTag.Halt;
  readonly error: Cause<E>;
}

export interface End {
  readonly _tag: HandoffSignalTag.End;
  readonly reason: SinkEndReason;
}

/**
 * @@ type fncts.io.Stream.HandoffSignal
 */
export type HandoffSignal<E, A> = Emit<A> | Halt<E> | End;

/**
 * @@ type fncts.io.Stream.HandoffSignalOps
 */
export interface HandoffSignalOps {}
export const HandoffSignal: HandoffSignalOps = {};

/**
 * @@ static fncts.io.Stream.HandoffSignalOps Emit
 */
export function emit<A>(els: Conc<A>): HandoffSignal<never, A> {
  return { _tag: HandoffSignalTag.Emit, els };
}

/**
 * @@ static fncts.io.Stream.HandoffSignalOps Halt
 */
export function halt<E>(error: Cause<E>): HandoffSignal<E, never> {
  return { _tag: HandoffSignalTag.Halt, error };
}

/**
 * @@ static fncts.io.Stream.HandoffSignalOps End
 */
export function end(reason: SinkEndReason): HandoffSignal<never, never> {
  return { _tag: HandoffSignalTag.End, reason };
}

/**
 * @@ fluent fncts.io.Stream.HandoffSignal match
 */
export function matchSignal<E, A, B, D, F>(
  signal: HandoffSignal<E, A>,
  cases: {
    Emit: (_: Emit<A>) => B;
    Halt: (_: Halt<E>) => D;
    End: (_: End) => F;
  },
): B | D | F {
  switch (signal._tag) {
    case HandoffSignalTag.Emit:
      return cases.Emit(signal);
    case HandoffSignalTag.Halt:
      return cases.Halt(signal);
    case HandoffSignalTag.End:
      return cases.End(signal);
  }
}
