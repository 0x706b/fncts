import type * as P from "../../typeclass.js";

import { identity } from "../function.js";
import { EitherTag, Left, Right } from "./definition.js";

/**
 * @@ fluent fncts.Either ap
 */
export function ap<E1, B, A, E2>(self: Either<E1, (a: A) => B>, fa: Either<E2, A>): Either<E1 | E2, B> {
  self.concrete();
  fa.concrete();
  return self._tag === EitherTag.Left ? self : fa._tag === EitherTag.Left ? fa : Right(self.right(fa.right));
}

/**
 * @@ fluent fncts.Either bimap
 */
export function bimap<E1, A, E2, B>(self: Either<E1, A>, f: (e: E1) => E2, g: (a: A) => B): Either<E2, B> {
  self.concrete();
  return self._tag === EitherTag.Left ? Left(f(self.left)) : Right(g(self.right));
}

/**
 * @@ fluent fncts.Either catchAll
 */
export function catchAll<A, E1, E2, B>(self: Either<E1, A>, f: (e: E1) => Either<E2, B>): Either<E2, A | B> {
  self.concrete();
  return self._tag === EitherTag.Left ? f(self.left) : self;
}

/**
 * @@ fluent fncts.Either catchJust
 */
export function catchJust<A, E1, E2, B>(
  self: Either<E1, A>,
  f: (e: E1) => Maybe<Either<E2, B>>,
): Either<E1 | E2, A | B> {
  return self.catchAll((e): Either<E1 | E2, A | B> => f(e).getOrElse(self));
}

/**
 * @@ fluent fncts.Either catchMap
 */
export function catchMap<A, E, B>(self: Either<E, A>, f: (e: E) => B): Either<never, A | B> {
  return self.catchAll((e) => Right(f(e)));
}

/**
 * @@ fluent fncts.Either flatMap
 */
export function flatMap<E1, A, E2, B>(self: Either<E1, A>, f: (a: A) => Either<E2, B>): Either<E1 | E2, B> {
  self.concrete();
  return self._tag === EitherTag.Left ? self : f(self.right);
}

/**
 * @@ fluent fncts.Either foldLeft
 */
export function foldLeft<E, A, B>(self: Either<E, A>, b: B, f: (b: B, a: A) => B): B {
  self.concrete();
  return self._tag === EitherTag.Left ? b : f(b, self.right);
}

/**
 * @@ fluent fncts.Either foldMap
 */
export function foldMap<E, A, M>(self: Either<E, A>, f: (a: A) => M, /** @@ auto */ M: P.Monoid<M>): M {
  self.concrete();
  return self._tag === EitherTag.Left ? M.nat : f(self.right);
}

/**
 * @@ fluent fncts.Either foldRight
 */
export function foldRight<E, A, B>(self: Either<E, A>, b: B, f: (a: A, b: B) => B): B {
  self.concrete();
  return self._tag === EitherTag.Left ? b : f(self.right, b);
}

/**
 * @@ getter fncts.Either getLeft
 */
export function getLeft<E, A>(self: Either<E, A>): Maybe<E> {
  return self.match(
    (e) => Just(e),
    (_a) => Nothing(),
  );
}

/**
 * @@ fluent fncts.Either getOrElse
 */
export function getOrElse<A, E, B>(self: Either<E, A>, orElse: (e: E) => B): A | B {
  return self.match(orElse, identity);
}

/**
 * @@ getter fncts.Either getRight
 */
export function getRight<E, A>(self: Either<E, A>): Maybe<A> {
  return self.match(
    (_e) => Nothing(),
    (a) => Just(a),
  );
}

export { isEither, isLeft, isRight } from "./definition.js";

/**
 * @@ static fncts.EitherOps map
 * @@ fluent fncts.Either map
 */
export function map<E, A, B>(self: Either<E, A>, f: (a: A) => B): Either<E, B> {
  self.concrete();
  return self._tag === EitherTag.Left ? self : Right(f(self.right));
}

/**
 * @@ fluent fncts.Either mapLeft
 */
export function mapLeft<A, E1, E2>(self: Either<E1, A>, f: (e: E1) => E2): Either<E2, A> {
  self.concrete();
  return self._tag === EitherTag.Left ? Left(f(self.left)) : self;
}

/**
 * @@ getter fncts.Either value
 */
export function merge<E, A>(self: Either<E, A>): E | A {
  return self.match(identity, identity);
}

/**
 * @@ fluent fncts.Either orElse
 */
export function orElse<E1, A, E2, B>(self: Either<E1, A>, that: Lazy<Either<E2, B>>): Either<E1 | E2, A | B> {
  self.concrete();
  return self._tag === EitherTag.Left ? that() : self;
}

/**
 * @@ getter fncts.Either swap
 */
export function swap<E, A>(self: Either<E, A>): Either<A, E> {
  self.concrete();
  return self._tag === EitherTag.Left ? Right(self.left) : Left(self.right);
}

/**
 * @@ fluent fncts.Either traverse
 */
export function traverse_<E, A, G extends Kind<Out<_>>, B>(
  self: Either<E, A>,
  f: (a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<Either<E, B>> {
  return self.match(
    (e) => G.pure(Left(e)),
    (a) => f(a).map((b) => Right(b)),
  );
}

export const traverse = <E, G extends Kind<Out<_>>, A, B>(
  self: Either<E, A>,
  f: (a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<Either<E, B>> => self.traverse(f, G);

/**
 * @@ fluent fncts.Either filter
 */
export function filter<E, A>(self: Either<E, A>, f: Predicate<A>, /** @@ auto */ M: P.Monoid<E>): Either<E, A> {
  self.concrete();
  return self._tag === EitherTag.Left ? self : f(self.right) ? self : Left(M.nat);
}

/**
 * @@ fluent fncts.Either filterMap
 */
export function filterMap<E, A, B>(
  self: Either<E, A>,
  f: (a: A) => Maybe<B>,
  /** @@ auto */ M: P.Monoid<E>,
): Either<E, B> {
  self.concrete();
  return self._tag === EitherTag.Left
    ? self
    : f(self.right).match(
        () => Left(M.nat),
        (b) => Right(b),
      );
}

/**
 * @@ fluent fncts.Either partition
 */
export function partition<E, A>(
  self: Either<E, A>,
  p: Predicate<A>,
  /** @@ auto */ M: P.Monoid<E>,
): readonly [Either<E, A>, Either<E, A>] {
  self.concrete();
  return self._tag === EitherTag.Left ? [self, self] : p(self.right) ? [Left(M.nat), self] : [self, Left(M.nat)];
}

/**
 * @@ fluent fncts.Either partitionMap
 */
export function partitionMap<E, A, B, C>(
  self: Either<E, A>,
  f: (a: A) => Either<B, C>,
  /** @@ auto */ M: P.Monoid<E>,
): readonly [Either<E, B>, Either<E, C>] {
  self.concrete();
  if (self._tag === EitherTag.Left) {
    return [self, self];
  }
  const fb: Either<B, C> = f(self.right);
  fb.concrete();
  switch (fb._tag) {
    case EitherTag.Left:
      return [Right(fb.left), Left(M.nat)];
    case EitherTag.Right:
      return [Left(M.nat), fb];
  }
}

/**
 * @@ getter fncts.Either toMaybe
 */
export function toMaybe<E, A>(self: Either<E, A>): Maybe<A> {
  return self.match(
    () => Nothing(),
    (a) => Just(a),
  );
}

/**
 * @@ fluent fncts.Either zip
 */
export function zip<E, A, E1, B>(self: Either<E, A>, that: Either<E1, B>): Either<E | E1, Zipped.Make<A, B>> {
  return self.zipWith(that, (a, b) => Zipped(a, b));
}

/**
 * @@ fluent fncts.Either zipWith
 */
export function zipWith<E1, A, E2, B, C>(
  self: Either<E1, A>,
  fb: Either<E2, B>,
  f: (a: A, b: B) => C,
): Either<E1 | E2, C> {
  self.concrete();
  fb.concrete();
  return self._tag === EitherTag.Left ? self : fb._tag === EitherTag.Left ? fb : Right(f(self.right, fb.right));
}

// codegen:start { preset: barrel, include: api/*.ts }
export * from "./api/align.js";
export * from "./api/alignWith.js";
// codegen:end
