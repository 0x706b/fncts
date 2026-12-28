import type { Foldable } from "@fncts/base/typeclass/Foldable";
import type { Monoid } from "@fncts/base/typeclass/Monoid";

/**
 * @@ type fncts.FoldableWithIndex
 * @@ derive nominal
 */
export interface FoldableWithIndex<F extends Kind<Out<_>>, K> extends Foldable<F> {
  readonly foldLeftWithIndex: <A, B>(fa: F<A>, b: B, f: (i: K, b: B, a: A) => B) => B;
  readonly foldRightWithIndex: <A, B>(fa: F<A>, b: Eval<B>, f: (i: K, a: A, b: Eval<B>) => Eval<B>) => Eval<B>;
}

/**
 * @@ type fncts.FoldableWithIndexOps
 */
export interface FoldableWithIndexOps {}

export const FoldableWithIndex: FoldableWithIndexOps = {};

/**
 * @@ fluent global foldLeftWithIndex
 */
export function foldLeftWithindex<F extends Kind<Out<_>>, K, A, B>(
  self: F<A>,
  b: B,
  f: (k: K, b: B, a: A) => B,
  /** @@ auto */ F: FoldableWithIndex<F, K>,
): B {
  return F.foldLeftWithIndex(self, b, f);
}

/**
 * @@ static fncts.FoldableWithIndexOps foldMapWithIndex
 */
export function foldMapWithIndex<F extends Kind<Out<_>>, K, A, M>(
  fa: F<A>,
  f: (k: K, a: A) => M,
  /** @@ auto */ _: {
    F: FoldableWithIndex<F, K>;
    M: Monoid<M>;
  },
): M {
  return fa.foldLeftWithIndex(_.M.nat, (i: K, b, a) => _.M.combine(b, f(i, a)));
}
