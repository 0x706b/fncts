import type { EqualsContext } from "../Equatable.js";
import type { DiffComputation } from "@fncts/base/data/Diff/env";

import { DiffResult } from "@fncts/base/data/Diff/DiffResult/definition";

import { hasInheritedTypeId } from "../../util/predicates.js";

export const enum MaybeTag {
  Just = "Just",
  Nothing = "Nothing",
}

export const MaybeVariance = Symbol.for("fncts.Maybe.Variance");
export type MaybeVariance = typeof MaybeVariance;

export const MaybeTypeId = Symbol.for("fncts.Maybe");
export type MaybeTypeId = typeof MaybeTypeId;

const IOTypeId = Symbol.for("fncts.io.IO");
type IOTypeId = typeof IOTypeId;

const _justHash    = Hashable.string("fncts.Just");
const _nothingHash = Hashable.string("fncts.Nothing");

/**
 * @@ type fncts.Maybe
 * @@ companion fncts.MaybeOps
 */
export abstract class Maybe<A> {
  declare [MaybeVariance]: {
    readonly _A: (_: never) => A;
  };
  readonly _ioOpCode = null;
  get [MaybeTypeId](): MaybeTypeId {
    return MaybeTypeId;
  }
  get [IOTypeId](): IOTypeId {
    return IOTypeId;
  }
  readonly trace?: string | undefined = undefined;
}

/**
 * @@ type fncts.Just
 * @@ companion fncts.JustOps
 */
export class Just<A> extends Maybe<A> implements Equatable {
  readonly _tag = MaybeTag.Just;
  constructor(
    readonly value: A,
    readonly trace?: string,
  ) {
    super();
  }
  [Symbol.diff](actual: unknown): DiffComputation {
    return Pure.defer(() => {
      if (!isMaybe(actual) || !actual.isJust()) {
        return Pure.succeedNow(DiffResult.different(this, actual));
      }

      return Diff.unknown
        .diff(this.value, actual.value)
        .map((diff) => DiffResult.sequence("Just", "(", ")", [{ _tag: "Change", diff }]));
    });
  }
  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return isMaybe(that) && that.isJust() && context.comparator(this.value, that.value);
  }
  get [Symbol.hash]() {
    return Hashable.combine(_justHash, Hashable.unknown(this.value));
  }
}

/**
 * @@ type fncts.Nothing
 * @@ companion fncts.NothingOps
 */
export class Nothing extends Maybe<never> implements Equatable {
  readonly _tag = MaybeTag.Nothing;
  constructor(readonly trace?: string) {
    super();
  }
  [Symbol.diff](actual: unknown): DiffComputation {
    return Pure.succeed(
      isMaybe(actual) && actual.isNothing() ? DiffResult.identical(this) : DiffResult.different(this, actual),
    );
  }
  [Symbol.equals](that: unknown): boolean {
    return isMaybe(that) && that.isNothing();
  }
  get [Symbol.hash]() {
    return _nothingHash;
  }
}

/**
 * @@ unify fncts.Maybe
 */
export function unifyMaybe<X extends Maybe<any>>(
  self: X,
): Maybe<[X] extends [{ [MaybeVariance]: { _A: (_: never) => infer A } }] ? A : never> {
  return self;
}

/**
 * @@ static fncts.MaybeOps isMaybe
 */
export function isMaybe(u: unknown): u is Maybe<unknown> {
  return hasInheritedTypeId(u, MaybeTypeId);
}

/**
 * A type predicate determining if a `Maybe` is `Just`
 *
 * @@ fluent fncts.Maybe isJust
 */
export function isJust<A>(self: Maybe<A>): self is Just<A> {
  self.concrete();
  return self._tag === MaybeTag.Just;
}

/**
 * A type predicate determining if a `Maybe` is `Nothing`
 *
 * @@ fluent fncts.Maybe isNothing
 */
export function isNothing<A>(self: Maybe<A>): self is Nothing {
  self.concrete();
  return self._tag === MaybeTag.Nothing;
}

/**
 * @@ fluent fncts.Maybe concrete
 * @@ static fncts.MaybeOps concrete
 * @@ macro remove
 */
export function concrete<A>(self: Maybe<A>): asserts self is Just<A> | Nothing {
  //
}
