import type * as P from "@fncts/base/typeclass";

import { empty } from "@fncts/base/collection/immutable/ReadonlyArray/constructors";

/**
 * @@ implicit
 */
export const Functor: P.Functor<ReadonlyArray> = {
  map: (fa, f) => fa.mapWithIndex((_, a) => f(a)),
};

/**
 * @@ implicit
 */
export const FunctorWithIndex: P.FunctorWithIndex<ReadonlyArray, number> = {
  ...Functor,
  mapWithIndex: (fa, f) => fa.mapWithIndex(f),
};

/**
 * @@ implicit
 */
export const Apply: P.Apply<ReadonlyArray> = {
  ...Functor,
  zip: (fa, fb) => fa.cross(fb),
  zipWith: (fa, fb, f) => fa.crossWith(fb, f),
};

/**
 * @@ implicit
 */
export const Applicative: P.Applicative<ReadonlyArray> = {
  ...Apply,
  pure: (a) => [a],
};

/**
 * @@ implicit
 */
export const Alt: P.Alt<ReadonlyArray> = {
  ...Functor,
  alt: (fa, that) => fa.alt(that),
};

/**
 * @@ implicit
 */
export const Alternative: P.Alternative<ReadonlyArray> = {
  ...Applicative,
  ...Alt,
  nil: empty,
};

/**
 * @@ implicit
 */
export const Align: P.Align<ReadonlyArray> = {
  ...Functor,
  alignWith: (fa, fb, f) => fa.alignWith(fb, f),
  nil: empty,
};

/**
 * @@ implicit
 */
export const Filterable: P.Filterable<ReadonlyArray> = {
  ...Functor,
  filter: <A>(fa: ReadonlyArray<A>, p: Predicate<A>) => fa.filterWithIndex((_, a) => p(a)),
  filterMap: (fa, f) => fa.filterMapWithIndex((_, a) => f(a)),
  partition: <A>(fa: ReadonlyArray<A>, p: Predicate<A>) => fa.partition(p),
  partitionMap: (fa, f) => fa.partitionMap(f),
};

/**
 * @@ implicit
 */
export const FilterableWithIndex: P.FilterableWithIndex<ReadonlyArray, number> = {
  ...FunctorWithIndex,
  ...Filterable,
  filterWithIndex: ((fa: ReadonlyArray<any>, p: PredicateWithIndex<number, any>) =>
    fa.filterWithIndex(p)) as P.FilterableWithIndex<ReadonlyArray, number>["filterWithIndex"],
  filterMapWithIndex: (fa, f) => fa.filterMapWithIndex(f),
  partitionWithIndex: ((fa: ReadonlyArray<any>, p: PredicateWithIndex<number, any>) =>
    fa.partitionWithIndex(p)) as P.FilterableWithIndex<ReadonlyArray, number>["partitionWithIndex"],
  partitionMapWithIndex: (fa, f) => fa.partitionMapWithIndex(f),
};

/**
 * @@ implicit
 */
export const Foldable: P.Foldable<ReadonlyArray> = {
  foldLeft: (fa, b, f) => fa.foldLeft(b, f),
  foldRight: (fa, b, f) => fa.foldRight(b, f),
};

/**
 * @@ implicit
 */
export const FoldableWithIndex: P.FoldableWithIndex<ReadonlyArray, number> = {
  ...Foldable,
  foldLeftWithIndex: (fa, b, f) => fa.foldLeftWithIndex(b, f),
  foldRightWithIndex: (fa, b, f) => fa.foldRightWithIndex(b, f),
};

/**
 * @@ implicit
 */
export const FlatMap: P.FlatMap<ReadonlyArray> = {
  ...Functor,
  flatMap: (fa, f) => fa.flatMapWithIndex((_, a) => f(a)),
};

/**
 * @@ implicit
 */
export const Monad: P.Monad<ReadonlyArray> = {
  ...Applicative,
  ...FlatMap,
};

/**
 * @@ implicit
 */
export const Traversable: P.Traversable<ReadonlyArray> = {
  ...Functor,
  ...Foldable,
  traverse: (fa, f, G) => fa.traverse(f, G),
};

/**
 * @@ implicit
 */
export const ArrayTraversable: P.Traversable<Array> = Traversable as any;

/**
 * @@ implicit
 */
export const TraversableWithIndex: P.TraversableWithIndex<ReadonlyArray, number> = {
  ...Traversable,
  ...FoldableWithIndex,
  ...FunctorWithIndex,
  traverseWithIndex: (fa, f, G) => fa.traverseWithIndex(f, G),
};

/**
 * @@ implicit
 */
export const ArrayTraversableWithIndex: P.TraversableWithIndex<Array, number> = TraversableWithIndex as any;

/**
 * @@ implicit
 */
export const Witherable: P.Witherable<ReadonlyArray> = {
  ...Traversable,
  ...Filterable,
  wither: (fa, f, G) => fa.wither(f, G),
  wilt: (fa, f, G) => fa.wilt(f, G),
};

/**
 * @@ implicit
 */
export const WitherableWithIndex: P.WitherableWithIndex<ReadonlyArray, number> = {
  ...TraversableWithIndex,
  ...FilterableWithIndex,
  ...Witherable,
  witherWithIndex: (fa, f, G) => fa.witherWithIndex(f, G),
  wiltWithIndex: (fa, f, G) => fa.wiltWithIndex(f, G),
};

export const ArrayWitherableWithIndex: P.WitherableWithIndex<Array, number> = WitherableWithIndex as any;
