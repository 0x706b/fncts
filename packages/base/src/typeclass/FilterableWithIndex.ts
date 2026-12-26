import type { Filterable } from "@fncts/base/typeclass/Filterable";
import type { FunctorWithIndex } from "@fncts/base/typeclass/FunctorWithIndex";

/**
 * @@ type fncts.FilterableWithIndex
 * @@ derive nominal
 */
export interface FilterableWithIndex<F extends Kind<Out<_>>, K> extends FunctorWithIndex<F, K>, Filterable<F> {
  readonly filterWithIndex: {
    <A, B extends A>(fa: F<A>, refinement: RefinementWithIndex<K, A, B>): F<B>;
    <A>(fa: F<A>, predicate: PredicateWithIndex<K, A>): F<A>;
  };
  readonly filterMapWithIndex: <A, B>(fa: F<A>, f: (i: K, a: A) => Maybe<B>) => F<B>;
  readonly partitionWithIndex: {
    <A, B extends A>(fa: F<A>, refinement: RefinementWithIndex<K, A, B>): readonly [F<A>, F<B>];
    <A>(fa: F<A>, predicate: PredicateWithIndex<K, A>): readonly [F<A>, F<A>];
  };
  readonly partitionMapWithIndex: <A, B, B1>(fa: F<A>, f: (i: K, a: A) => Either<B, B1>) => readonly [F<B>, F<B1>];
}

/**
 * @@ type fncts.FilterableWithIndexOps
 */
export interface FilterableWithIndexOps {}

export const FilterableWithIndex: FilterableWithIndexOps = {};
