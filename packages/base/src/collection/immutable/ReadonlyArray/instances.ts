import type { ReadonlyArrayF } from "@fncts/base/collection/immutable/ReadonlyArray/definition";
import type * as P from "@fncts/base/typeclass";

import {
  alignWith,
  alt,
  cross,
  crossWith,
  filter,
  filterMap,
  filterMapWithIndex,
  filterWithIndex,
  flatMap,
  foldLeft,
  foldLeftWithIndex,
  foldRight,
  foldRightWithIndex,
  map,
  mapWithIndex,
  partition,
  partitionMap,
  partitionMapWithIndex,
  partitionWithIndex,
  traverse,
  traverseWithIndex,
  wilt,
  wiltWithIndex,
  wither,
  witherWithIndex,
} from "@fncts/base/collection/immutable/ReadonlyArray/api";
import { empty } from "@fncts/base/collection/immutable/ReadonlyArray/constructors";

/**
 * @@ implicit
 */
export const Align = HKT.instance<P.Align<ReadonlyArrayF>>({
  map,
  alignWith,
  nil: empty,
});
/**
 * @@ implicit
 */
export const Functor = HKT.instance<P.Functor<ReadonlyArrayF>>({
  map,
});
/**
 * @@ implicit
 */
export const FunctorWithIndex = HKT.instance<P.FunctorWithIndex<ReadonlyArrayF>>({
  map,
  mapWithIndex,
});
/**
 * @@ implicit
 */
export const Apply = HKT.instance<P.Apply<ReadonlyArrayF>>({
  map,
  zip: cross,
  zipWith: crossWith,
});
/**
 * @@ implicit
 */
export const Applicative = HKT.instance<P.Applicative<ReadonlyArrayF>>({
  map,
  zip: cross,
  zipWith: crossWith,
  pure: (a) => [a],
});
/**
 * @@ implicit
 */
export const Alt = HKT.instance<P.Alt<ReadonlyArrayF>>({
  map,
  alt,
});
/**
 * @@ implicit
 */
export const Alternative = HKT.instance<P.Alternative<ReadonlyArrayF>>({
  map,
  zip: cross,
  zipWith: crossWith,
  pure: (a) => [a],
  alt,
  nil: empty,
});
/**
 * @@ implicit
 */
export const Filterable = HKT.instance<P.Filterable<ReadonlyArrayF>>({
  map,
  filter: filter,
  filterMap: filterMap,
  partition: partition,
  partitionMap: partitionMap,
});
/**
 * @@ implicit
 */
export const FilterableWithIndex = HKT.instance<P.FilterableWithIndex<ReadonlyArrayF>>({
  ...FunctorWithIndex,
  ...Filterable,
  filterWithIndex: filterWithIndex,
  filterMapWithIndex: filterMapWithIndex,
  partitionWithIndex: partitionWithIndex,
  partitionMapWithIndex: partitionMapWithIndex,
});
/**
 * @@ implicit
 */
export const Foldable = HKT.instance<P.Foldable<ReadonlyArrayF>>({
  foldLeft,
  foldRight,
});
/**
 * @@ implicit
 */
export const FoldableWithIndex = HKT.instance<P.FoldableWithIndex<ReadonlyArrayF>>({
  ...Foldable,
  foldLeftWithIndex,
  foldRightWithIndex,
});
/**
 * @@ implicit
 */
export const FlatMap = HKT.instance<P.FlatMap<ReadonlyArrayF>>({
  ...Functor,
  flatMap,
});
/**
 * @@ implicit
 */
export const Monad = HKT.instance<P.Monad<ReadonlyArrayF>>({
  ...Applicative,
  ...FlatMap,
});
/**
 * @@ implicit
 */
export const Traversable = HKT.instance<P.Traversable<ReadonlyArrayF>>({
  ...Functor,
  ...Foldable,
  traverse,
});
/**
 * @@ implicit
 */
export const TraversableWithIndex = HKT.instance<P.TraversableWithIndex<ReadonlyArrayF>>({
  ...Traversable,
  ...FoldableWithIndex,
  ...FunctorWithIndex,
  traverseWithIndex,
});
/**
 * @@ implicit
 */
export const Witherable = HKT.instance<P.Witherable<ReadonlyArrayF>>({
  ...Traversable,
  ...Filterable,
  wither,
  wilt,
});
/**
 * @@ implicit
 */
export const WitherableWithIndex = HKT.instance<P.WitherableWithIndex<ReadonlyArrayF>>({
  ...TraversableWithIndex,
  ...FilterableWithIndex,
  ...Witherable,
  witherWithIndex,
  wiltWithIndex,
});
