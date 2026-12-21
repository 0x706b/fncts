import type { EitherT } from "./definition.js";
import type * as P from "@fncts/base/typeclass";

/**
 * @@ static fncts.EitherTOps bimap
 */
export function bimap<F extends Kind<Out<_>>>(F: P.Functor<F>) {
  return <E, A, E1, B>(f: (e: E) => E1, g: (a: A) => B): ((self: EitherT<F, E, A>) => EitherT<F, E1, B>) =>
    (self) =>
      F.map(self, (either) => either.bimap(f, g));
}

/**
 * @@ static fncts.EitherTOps flatMap
 */
export function flatMap<F extends Kind<Out<_>>>(F: P.Monad<F>) {
  return <A, E1, B>(f: (a: A) => EitherT<F, E1, B>): (<E>(self: EitherT<F, E, A>) => EitherT<F, E | E1, B>) =>
    <E>(self: EitherT<F, E, A>) =>
      F.flatMap(self, (either) =>
        either.match(
          (e) => F.pure<Either<E | E1, B>>(Either.left(e)),
          (a) => f(a),
        ),
      );
}

/**
 * @@ static fncts.EitherTOps getMonadExcept
 */
export function getMonadExcept<F extends Kind<Out<_>>>(
  /** @@ auto */ F: P.Monad<F>,
): P.MonadExcept<EitherT<F, _, _>> {
  return {
    map: (fa, f) => F.map(fa, (either) => either.map(f)),
    zip: (fa, fb) => F.zipWith(fa, fb, (a, b) => a.zip(b)),
    zipWith: (fa, fb, f) => F.zipWith(fa, fb, (a, b) => a.zipWith(b, f)),
    pure: (a) => F.pure(Either.right(a)),
    flatMap: (fa, f) =>
      F.flatMap(fa, (either) =>
        either.match(
          (e) => F.pure(Either.left(e)),
          (a) => f(a),
        ),
      ),
    fail: (e) => F.pure(Either.left(e)),
    catchAll: (fa, f) =>
      F.flatMap(fa, (either) =>
        either.match(
          (e) => f(e),
          (a) => F.pure(Either.right(a)),
        ),
      ),
  };
}

/**
 * @@ static fncts.EitherTOps left
 */
export function left<F extends Kind<Out<_>>>(F: P.Pointed<F>): <E, A = never>(e: E) => EitherT<F, E, A> {
  return <E, A = never>(e: E) => F.pure<Either<E, A>>(Either.left(e));
}

/**
 * @@ static fncts.EitherTOps leftF
 */
export function leftF<F extends Kind<Out<_>>>(F: P.Functor<F>): <E = never, A = never>(self: F<E>) => EitherT<F, E, A> {
  return <E = never, A = never>(self: F<E>) => F.map(self, (e): Either<E, A> => Either.left(e));
}

/**
 * @@ static fncts.EitherTOps __call
 */
export function make<F extends Kind<Out<_>>, E, A>(self: F<Either<E, A>>): EitherT<F, E, A> {
  return self;
}

/**
 * @@ static fncts.EitherTOps map
 */
export function map<F extends Kind<Out<_>>>(F: P.Functor<F>) {
  return <A, B>(f: (a: A) => B): (<E>(self: EitherT<F, E, A>) => EitherT<F, E, B>) =>
    (self) =>
      F.map(self, (either) => either.map(f));
}

/**
 * @@ static fncts.EitherTOps mapLeft
 */
export function mapLeft<F extends Kind<Out<_>>>(F: P.Functor<F>) {
  return <E, E1>(f: (e: E) => E1): (<A>(self: EitherT<F, E, A>) => EitherT<F, E1, A>) =>
    (self) =>
      F.map(self, (either) => either.mapLeft(f));
}

/**
 * @@ static fncts.EitherTOps orElse
 */
export function orElse<F extends Kind<Out<_>>>(F: P.Monad<F>) {
  return <E1, B>(that: Lazy<EitherT<F, E1, B>>): (<E, A>(self: EitherT<F, E, A>) => EitherT<F, E | E1, A | B>) =>
    <E, A>(self: EitherT<F, E, A>) =>
      F.flatMap(self, (either) =>
        either.match(
          () => that(),
          () => F.pure(either),
        ),
      );
}

/**
 * @@ static fncts.EitherTOps right
 */
export function right<F extends Kind<Out<_>>>(F: P.Pointed<F>): <E = never, A = never>(a: A) => EitherT<F, E, A> {
  return <E = never, A = never>(a: A) => F.pure<Either<E, A>>(Either.right(a));
}

/**
 * @@ static fncts.EitherTOps rightF
 */
export function rightF<F extends Kind<Out<_>>>(F: P.Functor<F>): <E = never, A = never>(self: F<A>) => EitherT<F, E, A> {
  return <E = never, A = never>(self: F<A>) => F.map(self, (a): Either<E, A> => Either.right(a));
}

/**
 * @@ static fncts.EitherTOps zipWith
 */
export function zipWith<F extends Kind<Out<_>>>(F: P.Apply<F>) {
  return <A, E1, B, C>(
      that: EitherT<F, E1, B>,
      f: (a: A, b: B) => C,
    ): (<E>(self: EitherT<F, E, A>) => EitherT<F, E | E1, C>) =>
    (self) =>
      F.zipWith(self, that, (a, b) => a.zipWith(b, f));
}

