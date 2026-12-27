import { PurePrimitive, PureTag } from "@fncts/base/control/Pure/definition";

import { tuple } from "../../data/function.js";

/**
 * @@ pipeable fncts.control.Pure zipLeft
 */
export function zipLeft<W, S, R1, E1, B>(fb: Pure<W, S, S, R1, E1, B>) {
  return <R, E, A>(fa: Pure<W, S, S, R, E, A>): Pure<W, S, S, R & R1, E | E1, A> => {
    return fa.crossWith(fb, (a, _) => a);
  };
}

/**
 * @@ pipeable fncts.control.Pure zipRight
 */
export function zipRight<W, S, R1, E1, B>(fb: Pure<W, S, S, R1, E1, B>) {
  return <R, E, A>(fa: Pure<W, S, S, R, E, A>): Pure<W, S, S, R & R1, E | E1, B> => {
    return fa.crossWith(fb, (_, b) => b);
  };
}

/**
 * @@ pipeable fncts.control.Pure flatMap
 */
export function flatMap<S2, A, W1, S3, R1, E1, B>(f: (a: A) => Pure<W1, S2, S3, R1, E1, B>) {
  return <W, S1, R, E>(ma: Pure<W, S1, S2, R, E, A>): Pure<W | W1, S1, S3, R1 & R, E1 | E, B> => {
    const z = new PurePrimitive(PureTag.Chain) as any;
    z.i0    = ma;
    z.i1    = f;
    return z;
  };
}

/**
 * @@ pipeable fncts.control.Pure cross
 */
export function cross<W, S, R1, E1, B>(fb: Pure<W, S, S, R1, E1, B>) {
  return <R, E, A>(fa: Pure<W, S, S, R, E, A>): Pure<W, S, S, R & R1, E | E1, readonly [A, B]> => {
    return fa.crossWith(fb, tuple);
  };
}

/**
 * @@ pipeable fncts.control.Pure crossWith
 */
export function crossWith<W, S, A, R1, E1, B, C>(fb: Pure<W, S, S, R1, E1, B>, f: (a: A, b: B) => C) {
  return <R, E>(fa: Pure<W, S, S, R, E, A>): Pure<W, S, S, R & R1, E | E1, C> => {
    return fa.flatMap((a) => fb.map((b) => f(a, b)));
  };
}

/**
 * @@ static fncts.control.PureOps defer
 */
export function defer<W, S1, S2, R, E, A>(
  ma: Lazy<Pure<W, S1, S2, R, E, A>>,
  __tsplusTrace?: string,
): Pure<W, S1, S2, R, E, A> {
  const z = new PurePrimitive(PureTag.Defer) as any;
  z.i0    = ma;
  return z;
}

/**
 * @@ static fncts.control.PureOps environment
 */
export function environment<R>(): Pure<never, unknown, never, R, never, Environment<R>> {
  const z = new PurePrimitive(PureTag.Access) as any;
  z.i0    = (r: any) => Pure.succeedNow(r);
  return z;
}

/**
 * @@ static fncts.control.PureOps environmentWith
 */
export function environmentWith<R0, A>(f: (r: Environment<R0>) => A): Pure<never, unknown, never, R0, never, A> {
  const z = new PurePrimitive(PureTag.Access) as any;
  z.i0    = (r: any) => Pure.succeedNow(f(r));
  return z;
}

/**
 * @@ static fncts.control.PureOps environmentWithPure
 */
export function environmentWithPure<R0, W, S1, S2, R, E, A>(
  f: (r: Environment<R0>) => Pure<W, S1, S2, R, E, A>,
): Pure<W, S1, S2, R | R0, E, A> {
  const z = new PurePrimitive(PureTag.Access) as any;
  z.i0    = f;
  return z;
}

/**
 * Constructs a computation that returns the initial state unchanged.
 *
 * @@ static fncts.control.PureOps get
 */
export function get<S>(): Pure<never, S, S, never, never, S> {
  return Pure.modify((s) => [s, s]);
}

/**
 * @@ static fncts.control.PureOps gets
 */
export function gets<S, A>(f: (s: S) => A): Pure<never, S, S, never, never, A> {
  return Pure.modify((s) => [f(s), s]);
}

/**
 * @@ static fncts.control.PureOps getsPure
 */
export function getsPure<S, W, R, E, A>(f: (s: S) => Pure<W, S, S, R, E, A>): Pure<W, S, S, R, E, A> {
  return Pure.get<S>().flatMap(f);
}

/**
 * @@ pipeable fncts.control.Pure map
 */
export function map<A, B>(f: (a: A) => B) {
  return <W, S1, S2, R, E>(fa: Pure<W, S1, S2, R, E, A>): Pure<W, S1, S2, R, E, B> => {
    return fa.flatMap((a) => Pure.succeedNow(f(a)));
  };
}

/**
 * Constructs a computation from the specified modify function
 *
 * @@ static fncts.control.PureOps modify
 */
export function modify<S1, S2, A>(f: (s: S1) => readonly [A, S2]): Pure<never, S1, S2, never, never, A> {
  const z = new PurePrimitive(PureTag.Modify) as any;
  z.i0    = f;
  return z;
}

/**
 * @@ pipeable fncts.control.Pure provideEnvironment
 */
export function provideEnvironment<R>(r: Environment<R>) {
  return <W, S1, S2, E, A>(fa: Pure<W, S1, S2, R, E, A>): Pure<W, S1, S2, never, E, A> => {
    const z = new PurePrimitive(PureTag.Provide) as any;
    z.i0    = fa;
    z.i1    = r;
    return z;
  };
}

/**
 * Constructs a computation that sets the state to the specified value.
 *
 * @@ static fncts.control.PureOps put
 */
export function put<S>(s: S): Pure<never, unknown, S, never, never, void> {
  return Pure.modify(() => [undefined, s]);
}

/**
 * @@ static fncts.control.PureOps succeed
 */
export function succeed<A, W = never, S1 = unknown, S2 = never>(
  effect: Lazy<A>,
  __tsplusTrace?: string,
): Pure<W, S1, S2, never, never, A> {
  const z = new PurePrimitive(PureTag.Succeed) as any;
  z.i0    = effect;
  return z;
}

/**
 * @@ static fncts.control.PureOps succeedNow
 */
export function succeedNow<A, W = never, S1 = unknown, S2 = never>(
  a: A,
  __tsplusTrace?: string,
): Pure<W, S1, S2, never, never, A> {
  const z = new PurePrimitive(PureTag.SucceedNow) as any;
  z.i0    = a;
  return z;
}

/**
 * @@ static fncts.control.PureOps unit
 */
export const unit: Pure<never, unknown, never, never, never, void> = Pure.succeedNow(undefined);

/**
 * Constructs a computation from the specified update function.
 *
 * @@ static fncts.control.PureOps update
 */
export function update<S1, S2>(f: (s: S1) => S2): Pure<never, S1, S2, never, never, void> {
  return Pure.modify((s) => [undefined, f(s)]);
}
