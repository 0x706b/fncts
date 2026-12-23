import type { EqualsContext } from "@fncts/base/data/Equatable";

export const enum EitherTag {
  Left = "Left",
  Right = "Right",
}

export const EitherVariance = Symbol.for("fncts.Either.Variance");
export type EitherVariance = typeof EitherVariance;

export const EitherTypeId = Symbol.for("fncts.data.Either");
export type EitherTypeId = typeof EitherTypeId;

export interface EitherF extends HKT {
  type: Either<this["E"], this["A"]>;
  variance: {
    E: "+";
    A: "+";
  };
}

const IOTypeId = Symbol.for("fncts.io.IO");
type IOTypeId = typeof IOTypeId;

/**
 * @@ type fncts.Either
 * @@ companion fncts.EitherOps
 */
export abstract class Either<E, A> {
  readonly [EitherTypeId]: EitherTypeId = EitherTypeId;
  readonly [IOTypeId]: IOTypeId         = IOTypeId;
  readonly trace?: string | undefined   = undefined;
  readonly _ioOpCode                    = null;
  declare [EitherVariance]: {
    readonly _E: (_: never) => E;
    readonly _A: (_: never) => A;
  };
}

const leftHash = Hashable.string(EitherTag.Left);

/**
 * @@ type fncts.Either.Left
 * @@ companion fncts.Either.LeftOps
 */
export class Left<E> extends Either<E, never> {
  readonly _tag = EitherTag.Left;
  constructor(
    readonly left: E,
    readonly trace?: string,
  ) {
    super();
  }

  get [Symbol.hash](): number {
    return Hashable.combine(leftHash, Hashable.unknown(this.left));
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return Either.isEither(that) && that.isLeft() && context.comparator(this.left, that.left);
  }
}

const rightHash = Hashable.string(EitherTag.Right);

/**
 * @@ type fncts.Either.Right
 * @@ companion fncts.Either.RightOps
 */
export class Right<A> extends Either<never, A> {
  readonly _tag = EitherTag.Right;
  constructor(
    readonly right: A,
    readonly trace?: string,
  ) {
    super();
  }

  get [Symbol.hash](): number {
    return Hashable.combine(rightHash, Hashable.unknown(this.right));
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return Either.isEither(that) && that.isRight() && context.comparator(this.right, that.right);
  }
}

/**
 * @@ unify fncts.Either
 */
export function unifyEither<X extends Either<any, any>>(
  self: X,
): Either<[X] extends [Either<infer E, any>] ? E : never, [X] extends [Either<any, infer A>] ? A : never> {
  return self;
}

/**
 * @@ fluent fncts.Either concrete
 * @@ static fncts.EitherOps concrete
 * @@ macro remove
 */
export function concrete<E, A>(self: Either<E, A>): asserts self is Left<E> | Right<A> {
  //
}
