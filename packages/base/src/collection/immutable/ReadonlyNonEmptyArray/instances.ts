import type * as P from "@fncts/base/typeclass";

import { make } from "@fncts/base/collection/immutable/ReadonlyNonEmptyArray/constructors";

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps Functor
 * @@ implicit
 */
export const Functor: P.Functor<ReadonlyNonEmptyArray> = {
  map: (fa, f) => fa.mapWithIndex((_, a) => f(a)),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps FunctorWithIndex
 * @@ implicit
 */
export const FunctorWithIndex: P.FunctorWithIndex<ReadonlyNonEmptyArray, number> = {
  ...Functor,
  mapWithIndex: (fa, f) => fa.mapWithIndex(f),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps Semialign
 * @@ implicit
 */
export const Semialign: P.Semialign<ReadonlyNonEmptyArray> = {
  ...Functor,
  alignWith: (fa, fb, f) => fa.alignWith(fb, f),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps Apply
 * @@ implicit
 */
export const Apply: P.Apply<ReadonlyNonEmptyArray> = {
  ...Functor,
  zip: (fa, fb) => fa.cross(fb),
  zipWith: (fa, fb, f) => fa.crossWith(fb, f),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps Applicative
 * @@ implicit
 */
export const Applicative: P.Applicative<ReadonlyNonEmptyArray> = {
  ...Apply,
  pure: make,
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps Monad
 * @@ implicit
 */
export const Monad: P.Monad<ReadonlyNonEmptyArray> = {
  ...Applicative,
  flatMap: (fa, f) => fa.flatMap1(f),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps Foldable
 * @@ implicit
 */
export const Foldable: P.Foldable<ReadonlyNonEmptyArray> = {
  foldLeft: (fa, b, f) => fa.foldLeft(b, f),
  foldRight: (fa, b, f) => fa.foldRight(b, f),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps FoldableWithIndex
 * @@ implicit
 */
export const FoldableWithIndex: P.FoldableWithIndex<ReadonlyNonEmptyArray, number> = {
  ...Foldable,
  foldLeftWithIndex: (fa, b, f) => fa.foldLeftWithIndex(b, f),
  foldRightWithIndex: (fa, b, f) => fa.foldRightWithIndex(b, f),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps Traversable
 * @@ implicit
 */
export const Traversable: P.Traversable<ReadonlyNonEmptyArray> = {
  ...Functor,
  ...Foldable,
  traverse: (fa, f, G) => fa.traverse(f, G),
};

/**
 * @@ static fncts.ReadonlyNonEmptyArrayOps TraversableWithIndex
 * @@ implicit
 */
export const TraversableWithIndex: P.TraversableWithIndex<ReadonlyNonEmptyArray, number> = {
  ...Functor,
  ...FunctorWithIndex,
  ...FoldableWithIndex,
  ...Traversable,
  traverseWithIndex: (fa, f, G) => fa.traverseWithIndex(f, G),
};
