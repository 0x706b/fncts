import type { DiffComputation } from "@fncts/base/data/Diff/env";
import type { EqualsContext } from "@fncts/base/data/Equatable";

import { map, succeedNow } from "@fncts/base/control/Pure/core";
import { unknown as diffUnknown } from "@fncts/base/data/Diff/api";
import { different, sequence } from "@fncts/base/data/Diff/DiffResult/constructors";
import { DiffResult } from "@fncts/base/data/Diff/DiffResult/definition";

export const enum EitherTag {
  Left = "Left",
  Right = "Right",
}

export const EitherVariance = Symbol.for("fncts.Either.Variance");
export type EitherVariance = typeof EitherVariance;

export const EitherTypeId = Symbol.for("fncts.data.Either");
export type EitherTypeId = typeof EitherTypeId;

const IOTypeId = Symbol.for("fncts.io.IO");
type IOTypeId = typeof IOTypeId;

/**
 * @@ type fncts.Either
 * @@ companion fncts.EitherOps
 */
export abstract class Either<E, A> {
  get [EitherTypeId](): EitherTypeId {
    return EitherTypeId;
  }
  get [IOTypeId](): IOTypeId {
    return IOTypeId;
  }
  readonly trace?: string | undefined = undefined;
  readonly _ioOpCode                  = null;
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

  [Symbol.diff](actual: unknown): DiffComputation {
    return Pure.defer(() => {
      if (!Either.isEither(actual) || !actual.isLeft()) {
        return succeedNow(different(this, actual));
      }
      return diffUnknown
        .diff(this.left, actual.left)
        .map((diff) => sequence("Left", "(", ")", [{ _tag: "Change", diff }]));
    });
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

  [Symbol.diff](actual: unknown): DiffComputation {
    return Pure.defer(() => {
      if (!Either.isEither(actual) || !actual.isRight()) {
        return succeedNow(DiffResult.different(this, actual));
      }

      return diffUnknown
        .diff(this.right, actual.right)
        .map((diff) => sequence("Right", "(", ")", [{ _tag: "Change", diff }]));
    });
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

/**
 * @@ static fncts.EitherOps isEither
 */
export function isEither(u: unknown): u is Either<unknown, unknown> {
  return hasInheritedTypeId(u, EitherTypeId);
}

/**
 * @@ fluent fncts.Either isLeft
 * @@ static fncts.EitherOps isLeft
 */
export function isLeft<E, A>(self: Either<E, A>): self is Left<E> {
  self.concrete();
  return self._tag === EitherTag.Left;
}

/**
 * @@ fluent fncts.Either isRight
 * @@ static fncts.EitherOps isRight
 */
export function isRight<E, A>(self: Either<E, A>): self is Right<A> {
  self.concrete();
  return self._tag === EitherTag.Right;
}
