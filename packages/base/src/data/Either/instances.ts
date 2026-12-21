import { left, right } from "@fncts/base/data/Either/constructors";
import { Either } from "@fncts/base/data/Either/definition";

import * as P from "../../typeclass.js";

/**
 * @@ static fncts.EitherOps Functor
 */
export const Functor: P.Functor<Either<Forall, _>> = {
  map: (fa, f) => fa.map(f),
};

/**
 * @@ static fncts.EitherOps Apply
 */
export const Apply: P.Apply<Either<Forall, _>> = {
  ...Functor,
  zip: (fa, fb) => fa.zip(fb),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
};

/**
 * @@ static fncts.EitherOps Applicative
 */
export const Applicative: P.Applicative<Either<Forall, _>> = {
  ...Apply,
  pure: right,
};

/**
 * @@ static fncts.EitherOps Monad
 */
export const Monad: P.Monad<Either<Forall, _>> = {
  ...Applicative,
  flatMap: (fa, f) => fa.flatMap(f),
};

/**
 * @@ static fncts.EitherOps MonadExcept
 * @@ implicit
 */
export const MonadExcept: P.MonadExcept<Either> = {
  ...Monad,
  fail: left,
  catchAll: (fa, f) => fa.catchAll(f),
};

/**
 * @@ static fncts.EitherOps getEq
 */
export function getEq<E, A>(EE: P.Eq<E>, EA: P.Eq<A>): P.Eq<Either<E, A>> {
  return P.Eq({
    equals: (y) => (x) =>
      x === y ||
      x.match(
        (e1) =>
          y.match(
            (e2) => EE.equals(e2)(e1),
            () => false,
          ),
        (a1) =>
          y.match(
            () => false,
            (a2) => EA.equals(a2)(a1),
          ),
      ),
  });
}

/**
 * @@ derive fncts.Eq[fncts.Either]<_> 10
 */
export function deriveEq<A extends Either<any, any>>(
  ...[left, right]: [A] extends [Either<infer E, infer A>] ? [left: P.Eq<E>, right: P.Eq<A>] : never
): P.Eq<A> {
  return Either.getEq(left, right);
}

/**
 * @@ static fncts.EitherOps getFilterable
 */
export function getFilterable<E>(/** @@ auto */ ME: P.Monoid<E>): P.Filterable<Either<E, _>> {
  return {
    ...Functor,
    partitionMap: (fa, f) => fa.partitionMap(f, ME),
    filter: (<A>(fa: Either<E, A>, p: Predicate<A>) => fa.filter(p, ME)) as P.Filterable<Either<E, _>>["filter"],
    filterMap: (fa, f) => fa.filterMap(f, ME),
    partition: (<A>(fa: Either<E, A>, p: Predicate<A>) => fa.partition(p, ME)) as P.Filterable<
      Either<E, _>
    >["partition"],
  };
}

/**
 * @@ derive fncts.Guard[fncts.Either]<_> 10
 */
export function deriveGuard<A extends Either<any, any>>(
  ...[left, right]: [A] extends [Either<infer E, infer A>] ? [left: Guard<E>, right: Guard<A>] : never
): Guard<A> {
  return Guard((u): u is A => {
    if (Either.isEither(u)) {
      if (u.isLeft()) {
        return left.is(u.left);
      }
      if (u.isRight()) {
        return right.is(u.right);
      }
    }
    return false;
  });
}
