import type { FreeBooleanAlgebraIO } from "./definition.js";

import { FreeBooleanAlgebra } from "../../data/FreeBooleanAlgebra.js";

/**
 * @@ fluent fncts.test.FreeBooleanAlgebraIO and
 * @@ operator fncts.test.FreeBooleanAlgebraIO &&
 */
export function and<R, E, A extends A1, R1, E1, A1>(
  self: FreeBooleanAlgebraIO<R, E, A>,
  that: FreeBooleanAlgebraIO<R1, E1, A1>,
): FreeBooleanAlgebraIO<R | R1, E | E1, A | A1> {
  return self.zipWith(that, (a, b) => a && b);
}

/**
 * @@ fluent fncts.test.FreeBooleanAlgebraIO or
 * @@ operator fncts.test.FreeBooleanAlgebraIO ||
 */
export function or<R, E, A extends A1, R1, E1, A1>(
  self: FreeBooleanAlgebraIO<R, E, A>,
  that: FreeBooleanAlgebraIO<R1, E1, A1>,
): FreeBooleanAlgebraIO<R | R1, E | E1, A | A1> {
  return self.zipWith(that, (a, b) => a || b);
}

/**
 * @@ fluent fncts.test.FreeBooleanAlgebraIO invert
 */
export function not<R, E, A>(self: FreeBooleanAlgebraIO<R, E, A>): FreeBooleanAlgebraIO<R, E, A> {
  return self.map((a) => a.invert);
}

/**
 * @@ getter fncts.test.FreeBooleanAlgebraIO isSuccess
 */
export function isSuccess<R, E, A>(self: FreeBooleanAlgebraIO<R, E, A>): IO<R, E, boolean> {
  return self.map((a) => a.isSuccess);
}

/**
 * @@ getter fncts.test.FreeBooleanAlgebraIO isFailure
 */
export function isFailure<R, E, A>(self: FreeBooleanAlgebraIO<R, E, A>): IO<R, E, boolean> {
  return self.map((a) => a.isFailure);
}

/**
 * @@ static fncts.test.FreeBooleanAlgebraIOOps success
 */
export function success<A>(a: A): FreeBooleanAlgebraIO<never, never, A> {
  return IO.succeedNow(FreeBooleanAlgebra.success(a));
}

/**
 * @@ static fncts.test.FreeBooleanAlgebraIOOps failure
 */
export function failure<A>(a: A): FreeBooleanAlgebraIO<never, never, A> {
  return IO.succeedNow(FreeBooleanAlgebra.failure(a));
}

/**
 * @@ static fncts.test.FreeBooleanAlgebraIOOps fromIO
 */
export function fromIO<R, E, A>(io: IO<R, E, A>): FreeBooleanAlgebraIO<R, E, A> {
  return io.map(FreeBooleanAlgebra.success);
}
