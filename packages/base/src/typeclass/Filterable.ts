import type { Functor } from "@fncts/base/typeclass/Functor";

/**
 * @@ type fncts.Filterable
 * @@ derive nominal
 */
export interface Filterable<F extends Kind<Out<_>>> extends Functor<F> {
  readonly filter: {
    <A, B extends A>(fa: F<A>, refinement: Refinement<A, B>): F<B>;
    <A>(fa: F<A>, predicate: Predicate<A>): F<A>;
  };
  readonly filterMap: <A, B>(fa: F<A>, f: (a: A) => Maybe<B>) => F<B>;
  readonly partition: {
    <A, B extends A>(fa: F<A>, refinement: Refinement<A, B>): readonly [F<A>, F<B>];
    <A>(fa: F<A>, predicate: Predicate<A>): readonly [F<A>, F<A>];
  };
  readonly partitionMap: <A, B, B1>(fa: F<A>, f: (a: A) => Either<B, B1>) => readonly [F<B>, F<B1>];
}

/**
 * @@ type fncts.FilterableOps
 */
export interface FilterableOps {}

export const Filterable: FilterableOps = {};

/**
 * @@ static fncts.FilterableOps filter
 * @@ fluent global filter
 */
export function filter<F extends Kind<Out<_>>, A, B extends A>(
  self: F<A>,
  refinement: Refinement<A, B>,
  /** @@ auto */ F: Filterable<F>,
): F<B>;
export function filter<F extends Kind<Out<_>>, A>(
  self: F<A>,
  predicate: Predicate<A>,
  /** @@ auto */ F: Filterable<F>,
): F<A>;
export function filter<F extends Kind<Out<_>>, A>(
  self: F<A>,
  predicate: Predicate<A>,
  /** @@ auto */ F: Filterable<F>,
): F<A> {
  return F.filter(self, predicate);
}

/**
 * @@ static fncts.FilterableOps filterMap
 * @@ fluent global filterMap
 */
export function filterMap<F extends Kind<Out<_>>, A, B>(
  self: F<A>,
  f: (a: A) => Maybe<B>,
  /** @@ auto */ F: Filterable<F>,
): F<B> {
  return F.filterMap(self, f);
}

/**
 * @@ static fncts.FilterableOps partition
 * @@ fluent global partition
 */
export function partition<F extends Kind<Out<_>>, A, B extends A>(
  self: F<A>,
  refinement: Refinement<A, B>,
  /** @@ auto */ F: Filterable<F>,
): readonly [F<A>, F<B>];
export function partition<F extends Kind<Out<_>>, A>(
  self: F<A>,
  predicate: Predicate<A>,
  /** @@ auto */ F: Filterable<F>,
): readonly [F<A>, F<A>];
export function partition<F extends Kind<Out<_>>, A>(
  self: F<A>,
  predicate: Predicate<A>,
  /** @@ auto */ F: Filterable<F>,
): readonly [F<A>, F<A>] {
  return F.partition(self, predicate);
}

/**
 * @@ static fncts.FilterableOps partitionMap
 * @@ fluent global partitionMap
 */
export function partitionMap<F extends Kind<Out<_>>, A, B, B1>(
  self: F<A>,
  f: (a: A) => Either<B, B1>,
  /** @@ auto */ F: Filterable<F>,
): readonly [F<B>, F<B1>] {
  return F.partitionMap(self, f);
}
