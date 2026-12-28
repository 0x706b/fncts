import type { Monoid } from "@fncts/base/typeclass/Monoid";

/**
 * @@ type fncts.Foldable
 * @@ derive nominal
 */
export interface Foldable<F extends Kind<Out<_>>> {
  readonly foldLeft: <A, B>(fa: F<A>, b: B, f: (b: B, a: A) => B) => B;
  readonly foldRight: <A, B>(fa: F<A>, b: Eval<B>, f: (a: A, b: Eval<B>) => Eval<B>) => Eval<B>;
}

/**
 * @@ type fncts.FoldableOps
 */
export interface FoldableOps {}

export const Foldable: FoldableOps = {};

/**
 * @@ static fncts.FoldableOps foldLeft
 * @@ fluent global foldLeft
 */
export function foldLeft<F extends Kind<Out<_>>, A, B>(
  self: F<A>,
  b: B,
  f: (b: B, a: A) => B,
  /** @@ auto */ F: Foldable<F>,
): B {
  return F.foldLeft(self, b, f);
}

/**
 * @@ static fncts.FoldableOps foldRight
 * @@ fluent global foldRight
 */
export function foldRight<F extends Kind<Out<_>>, A, B>(
  self: F<A>,
  b: Eval<B>,
  f: (a: A, b: Eval<B>) => Eval<B>,
  /** @@ auto */ F: Foldable<F>,
): Eval<B> {
  return F.foldRight(self, b, f);
}

/**
 * @@ static fncts.FoldableOps foldMap
 * @@ fluent global foldMap
 */
export function foldMap<F extends Kind<Out<_>>, A, M>(
  fa: F<A>,
  f: (a: A) => M,
  /** @@ auto */ _: {
    F: Foldable<F>;
    M: Monoid<M>;
  },
): M {
  return fa.foldLeft(_.M.nat, (b, a) => _.M.combine(b, f(a)));
}
