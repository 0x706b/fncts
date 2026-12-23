import * as P from "../../typeclass.js";

export const ExitVariance = Symbol.for("fncts.Exit");
export type ExitVariance = typeof ExitVariance;

export const ExitTypeId = Symbol.for("fncts.Exit");
export type ExitTypeId = typeof ExitTypeId;

/**
 * @@ type fncts.Exit
 */
export type Exit<E, A> = Success<A> | Failure<E>;

/**
 * @@ type fncts.ExitOps
 */
export interface ExitOps {}

export const Exit: ExitOps = {};

export const enum ExitTag {
  Success = "Success",
  Failure = "Failure",
}

const IOTypeId = Symbol.for("fncts.io.IO");
type IOTypeId = typeof IOTypeId;

const _failureHash = Hashable.string("fncts.Exit.Failure");
const _successHash = Hashable.string("fncts.Exit.Success");

/**
 * @@ type fncts.Exit.Failure
 * @@ companion fncts.Exit.FailureOps
 */
export class Failure<E> {
  readonly [ExitTypeId]: ExitTypeId = ExitTypeId;
  readonly _ioOpCode                = null;
  declare [ExitVariance]: {
    readonly _E: (_: never) => E;
    readonly _A: (_: never) => never;
  };
  readonly [IOTypeId]: IOTypeId = IOTypeId;
  readonly _tag                 = ExitTag.Failure;
  constructor(
    readonly cause: Cause<E>,
    readonly trace?: string,
  ) {}

  get [Symbol.hash](): number {
    return Hashable.combine(_failureHash, Hashable.unknown(this.cause));
  }
  [Symbol.equals](that: unknown): boolean {
    return isExit(that) && isFailure(that) && P.Equatable.strictEquals(this.cause, that.cause);
  }
}

/**
 * @@ type fncts.Exit.Success
 * @@ companion fncts.Exit.SuccessOps
 */
export class Success<A> implements P.Hashable, P.Equatable {
  readonly [ExitTypeId]: ExitTypeId = ExitTypeId;
  readonly _ioOpCode                = null;
  declare [ExitVariance]: {
    readonly _E: (_: never) => never;
    readonly _A: (_: never) => A;
  };
  readonly [IOTypeId]: IOTypeId = IOTypeId;
  readonly _tag                 = ExitTag.Success;
  constructor(
    readonly value: A,
    readonly trace?: string,
  ) {}

  get [Symbol.hash](): number {
    return Hashable.combine(_successHash, Hashable.unknown(this.value));
  }
  [Symbol.equals](that: unknown): boolean {
    return isExit(that) && isSuccess(that) && P.Equatable.strictEquals(this.value, that.value);
  }
}

/**
 * @@ static fncts.ExitOps isExit
 */
export function isExit(u: unknown): u is Exit<unknown, unknown> {
  return isObject(u) && ExitTypeId in u;
}

/**
 * @@ fluent fncts.Exit isFailure
 */
export function isFailure<E, A>(exit: Exit<E, A>): exit is Failure<E> {
  return exit._tag === ExitTag.Failure;
}

/**
 * @@ fluent fncts.Exit isInterrupt
 */
export function isInterrupt<E, A>(exit: Exit<E, A>): exit is Failure<E> {
  return exit.isFailure() ? exit.cause.interrupted : false;
}

/**
 * @@ fluent fncts.Exit isSuccess
 */
export function isSuccess<E, A>(exit: Exit<E, A>): exit is Success<A> {
  return exit._tag === ExitTag.Success;
}

/**
 * @@ unify fncts.Exit
 */
export function unifyExit<X extends Exit<any, any>>(
  _: X,
): Exit<[X] extends [Exit<infer E, any>] ? E : never, [X] extends [Exit<any, infer A>] ? A : never> {
  return _;
}
