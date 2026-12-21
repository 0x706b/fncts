import type * as P from "../../typeclass.js";

import { just } from "./constructors.js";

/**
 * @@ static fncts.MaybeOps Functor
 * @@ implicit
 */
export const Functor: P.Functor<Maybe> = {
  map: (fa, f) => fa.map(f),
};

/**
 * @@ static fncts.MaybeOps Apply
 * @@ implicit
 */
export const Apply: P.Apply<Maybe> = {
  ...Functor,
  zip: (fa, fb) => fa.zip(fb),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
};

/**
 * @@ static fncts.MaybeOps Applicative
 * @@ implicit
 */
export const Applicative: P.Applicative<Maybe> = {
  ...Apply,
  pure: just,
};

/**
 * @@ static fncts.MaybeOps Monad
 * @@ implicit
 */
export const Monad: P.Monad<Maybe> = {
  ...Applicative,
  flatMap: (fa, f) => fa.flatMap(f),
};

/**
 * @@ static fncts.MaybeOps Foldable
 * @@ implicit
 */
export const Foldable: P.Foldable<Maybe> = {
  foldLeft: (fa, b, f) => fa.foldLeft(b, f),
  foldRight: (fa, b, f) => fa.foldRight(b, f),
};

/**
 * @@ static fncts.MaybeOps Filterable
 * @@ implicit
 */
export const Filterable: P.Filterable<Maybe> = {
  ...Functor,
  filter: ((fa: Maybe<any>, p: Predicate<any>) => fa.filter(p)) as P.Filterable<Maybe>["filter"],
  filterMap: (fa, f) => fa.flatMap(f),
  partition: ((fa: Maybe<any>, p: Predicate<any>) => fa.partition(p)) as P.Filterable<Maybe>["partition"],
  partitionMap: (fa, f) => fa.partitionMap(f),
};

/**
 * @@ derive fncts.Guard[fncts.Maybe]<_> 10
 */
export function deriveGuard<A extends Maybe<any>>(
  ...[guard]: [A] extends [Maybe<infer A>] ? [guard: Guard<A>] : never
): Guard<A> {
  return Guard((u): u is A => {
    if (Maybe.isMaybe(u)) {
      if (u.isNothing()) {
        return true;
      }
      if (u.isJust()) {
        return guard.is(u.value);
      }
    }
    return false;
  });
}
