import type { Monoid } from "@fncts/base/typeclass";

export interface foldMap<S, A> {
  <M>(M: Monoid<M>): (f: (a: A) => M) => (s: S) => M;
}

export interface foldMapPartiallyApplied<A> {
  <M>(M: Monoid<M>): (f: (a: A) => M) => M;
}

/**
 * @@ type fncts.optics.Fold
 */
export interface Fold<S, A> {
  readonly foldMap: foldMap<S, A>;
}

export interface FoldPartiallyApplied<A> {
  readonly foldMap: foldMapPartiallyApplied<A>;
}

/**
 * @@ type fncts.optics.FoldOps
 */
export interface FoldOps {}

export const Fold: FoldOps = {};

export interface FoldMin<S, A> {
  readonly foldMap: foldMap<S, A>;
}

/**
 * @@ static fncts.optics.FoldOps __call
 */
export function makeFold<S, A>(F: FoldMin<S, A>): Fold<S, A> {
  return {
    foldMap: F.foldMap,
  };
}
