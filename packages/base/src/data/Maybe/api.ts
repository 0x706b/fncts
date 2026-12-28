import type { Eq, Monoid } from "@fncts/base/typeclass";
import type { Nullable } from "@fncts/base/types";

import { identity } from "../function.js";
import { MaybeTag } from "./definition.js";

/**
 * @@ fluent fncts.Maybe ap
 */
export function ap<B, A>(self: Maybe<(a: A) => B>, fa: Maybe<A>): Maybe<B> {
  self.concrete();
  fa.concrete();
  return self._tag === MaybeTag.Just && fa._tag === MaybeTag.Just ? Just(self.value(fa.value)) : Nothing();
}

/**
 * @@ fluent fncts.Maybe elem
 */
export function elem<A>(self: Maybe<A>, elem: A, /** @@ auto */ E: Eq<A>): boolean {
  self.concrete();
  return self._tag === MaybeTag.Just ? E.equals(self.value, elem) : false;
}

/**
 * @@ fluent fncts.Maybe filter
 */
export function filter<A>(self: Maybe<A>, p: Predicate<A>): Maybe<A>;
export function filter<A, B extends A>(self: Maybe<A>, p: Refinement<A, B>): Maybe<B>;
export function filter<A>(self: Maybe<A>, p: Predicate<A>): Maybe<A> {
  self.concrete();
  return self._tag === MaybeTag.Just && p(self.value) ? self : Nothing();
}
/**
 * @@ fluent fncts.Maybe filter
 */
export function filterMap<A, B>(self: Maybe<A>, f: (a: A) => Maybe<B>): Maybe<B> {
  return self.flatMap(f);
}
/**
 * Applies `f` to the value contained in `Maybe` if it is `Just` and returns the result,
 * otherwise returns `Nothing`.
 *
 * @@ fluent fncts.Maybe flatMap
 */
export function flatMap<A, B>(self: Maybe<A>, f: (a: A) => Maybe<B>): Maybe<B> {
  self.concrete();
  return self._tag === MaybeTag.Just ? f(self.value) : (self as Nothing);
}

/**
 * @@ getter fncts.Maybe flatten
 */
export function flatten<A>(self: Maybe<Maybe<A>>): Maybe<A> {
  return self.flatMap(identity);
}

/**
 * @@ fluent fncts.Maybe foldLeft
 */
export function foldLeft<A, B>(self: Maybe<A>, b: B, f: (b: B, a: A) => B): B {
  self.concrete();
  return self._tag === MaybeTag.Just ? f(b, self.value) : b;
}

/**
 * @@ fluent fncts.Maybe foldMap
 */
export function foldMap<A, M>(self: Maybe<A>, f: (a: A) => M, /** @@ auto */ M: Monoid<M>): M {
  self.concrete();
  return self._tag === MaybeTag.Just ? f(self.value) : M.nat;
}
/**
 * @@ fluent fncts.Maybe foldRight
 */
export function foldRight<A, B>(self: Maybe<A>, b: B, f: (a: A, b: B) => B): B {
  self.concrete();
  return self._tag === MaybeTag.Just ? f(self.value, b) : b;
}
/**
 * Extracts the value from `Maybe` if it exists, or returns the result of `orElse`.
 *
 * @@ fluent fncts.Maybe getOrElse
 */
export function getOrElse<A, B>(self: Maybe<A>, orElse: Lazy<B>): A | B {
  self.concrete();
  return self._tag === MaybeTag.Just ? self.value : orElse();
}

/**
 * @@ getter fncts.Maybe getOrThrow
 */
export function getOrThrow<A>(self: Maybe<A>): A {
  self.concrete();
  switch (self._tag) {
    case MaybeTag.Nothing:
      throw new NoSuchElementError("getOrThrow called on Nothing");
    case MaybeTag.Just:
      return self.value;
  }
}

/**
 * Applies `f` to the value contained in `Maybe` if it is `Just`, otherwise returns `Nothing`.
 *
 * @@ fluent fncts.Maybe map
 */
export function map<A, B>(self: Maybe<A>, f: (a: A) => B): Maybe<B> {
  self.concrete();
  return self._tag === MaybeTag.Just ? Just(f(self.value)) : (self as Nothing);
}

/**
 * `flatMap(fromNullable)`
 *
 * @@ fluent fncts.Maybe mapNullable
 */
export function mapNullable<A, B>(self: Maybe<A>, f: (a: A) => Nullable<B>): Maybe<NonNullable<B>> {
  return self.flatMap(Maybe.fromNullableK(f));
}

/**
 * @@ fluent fncts.Maybe orElse
 */
export function orElse<A, B>(self: Maybe<A>, fb: Lazy<Maybe<B>>): Maybe<A | B> {
  self.concrete();
  return self._tag === MaybeTag.Nothing ? fb() : self;
}
/**
 * @@ fluent fncts.Maybe partition
 */
export function partition<A>(self: Maybe<A>, p: Predicate<A>): readonly [Maybe<A>, Maybe<A>];
export function partition<A, B extends A>(self: Maybe<A>, p: Refinement<A, B>): readonly [Maybe<A>, Maybe<B>];
export function partition<A>(self: Maybe<A>, p: Predicate<A>): readonly [Maybe<A>, Maybe<A>] {
  self.concrete();
  return self._tag === MaybeTag.Just && p(self.value) ? [Nothing(), self] : [self, Nothing()];
}

/**
 * @@ fluent fncts.Maybe partitionMap
 */
export function partitionMap<A, B, C>(self: Maybe<A>, f: (a: A) => Either<B, C>): readonly [Maybe<B>, Maybe<C>] {
  self.concrete();
  if (self._tag === MaybeTag.Just) {
    return f(self.value).match(
      (b) => [Just(b), Nothing()],
      (c) => [Nothing(), Just(c)],
    );
  } else {
    return [Nothing(), Nothing()];
  }
}

/**
 * @@ fluent fncts.Maybe some
 */
export function some<A>(self: Maybe<A>, p: Predicate<A>): boolean {
  self.concrete();
  return self._tag === MaybeTag.Just ? p(self.value) : false;
}

/**
 * Extracts the value from `Maybe` if it is `Just`, otherwise returns `undefined`
 *
 * @@ getter fncts.Maybe value
 */
export function toUndefined<A>(self: Maybe<A>): A | undefined {
  return self.match(() => undefined, identity);
}

/**
 * @@ fluent fncts.Maybe zip
 */
export function zip<A, B>(self: Maybe<A>, that: Maybe<B>): Maybe<Zipped.Make<A, B>> {
  return self.zipWith(that, (a, b) => Zipped(a, b));
}

/**
 * @@ fluent fncts.Maybe zipWith
 */
export function zipWith<A, B, C>(self: Maybe<A>, fb: Maybe<B>, f: (a: A, b: B) => C): Maybe<C> {
  self.concrete();
  fb.concrete();
  return self._tag === MaybeTag.Just && fb._tag === MaybeTag.Just ? Just(f(self.value, fb.value)) : Nothing();
}
