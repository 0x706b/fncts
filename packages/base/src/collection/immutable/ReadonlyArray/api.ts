import type { Monoid } from "@fncts/base/typeclass";

import { EitherTag } from "@fncts/base/data/Either";
import { identity, pipe, tuple } from "@fncts/base/data/function";
import * as P from "@fncts/base/typeclass";

/**
 * @@ fluent fncts.ReadonlyArray align
 * @@ fluent fncts.Array align
 */
export function align<A, B>(self: ReadonlyArray<A>, fb: ReadonlyArray<B>): ReadonlyArray<These<A, B>> {
  return self.alignWith(fb, identity);
}

/**
 * @@ fluent fncts.ReadonlyArray alignWith
 * @@ fluent fncts.Array alignWith
 */
export function alignWith<A, B, C>(
  self: ReadonlyArray<A>,
  fb: ReadonlyArray<B>,
  f: (_: These<A, B>) => C,
): ReadonlyArray<C> {
  const selfArray = self;
  const thatArray = fb;
  const minlen    = Math.min(selfArray.length, thatArray.length);
  const maxlen    = Math.max(selfArray.length, thatArray.length);
  const ret       = Array<C>(maxlen);
  for (let i = 0; i < minlen; i++) {
    ret[i] = f(These.both(selfArray[i]!, thatArray[i]!));
  }
  if (minlen === maxlen) {
    return ret;
  } else if (selfArray.length > thatArray.length) {
    for (let i = minlen; i < maxlen; i++) {
      ret[i] = f(These.left(selfArray[i]!));
    }
  } else {
    for (let i = minlen; i < maxlen; i++) {
      ret[i] = f(These.right(thatArray[i]!));
    }
  }
  return ret;
}

/**
 * @@ fluent fncts.ReadonlyArray alt
 * @@ fluent fncts.Array alt
 */
export function alt<A, B>(self: ReadonlyArray<A>, that: Lazy<ReadonlyArray<B>>): ReadonlyArray<A | B> {
  return (<ReadonlyArray<A | B>>self).concat(that());
}

/**
 * @@ fluent fncts.ReadonlyArray ap
 * @@ fluent fncts.Array ap
 */
export function ap<B, A>(self: ReadonlyArray<(a: A) => B>, fa: ReadonlyArray<A>): ReadonlyArray<B> {
  return self.flatMap((f) => fa.map(f));
}

/**
 * @@ fluent fncts.ReadonlyArray append
 * @@ fluent fncts.Array append
 */
export function append<A, B>(self: ReadonlyArray<A>, last: B): ReadonlyArray<A | B> {
  const selfArray = self;
  const len       = selfArray.length;
  const r         = Array<A | B>(len + 1);
  r[len]          = last;
  for (let i = 0; i < len; i++) {
    r[i] = selfArray[i]!;
  }
  return r;
}

/**
 * @@ static fncts.ReadonlyArrayOps chainRecBreadthFirst
 * @@ static fncts.ArrayOps chainRecBreadthFirst
 */
export function chainRecBreadthFirst<A, B>(a: A, f: (a: A) => ReadonlyArray<Either<A, B>>): ReadonlyArray<B> {
  const initial                     = f(a);
  const buffer: Array<Either<A, B>> = [];
  const out: Array<B>               = [];

  function go(e: Either<A, B>): void {
    Either.concrete(e);
    if (e._tag === EitherTag.Left) {
      f(e.left).forEach((v) => buffer.push(v));
    } else {
      out.push(e.right);
    }
  }

  for (const e of initial) {
    go(e);
  }

  while (buffer.length > 0) {
    go(buffer.shift()!);
  }

  return out;
}

/**
 * @@ static fncts.ReadonlyArrayOps chainRecDepthFirst
 * @@ static fncts.ArrayOps chainRecDepthFirst
 */
export function chainRecDepthFirst<A, B>(a: A, f: (a: A) => ReadonlyArray<Either<A, B>>): ReadonlyArray<B> {
  const buffer   = f(a).slice();
  const out: B[] = [];

  while (buffer.length > 0) {
    const e = buffer.shift()!;
    Either.concrete(e);
    if (e._tag === EitherTag.Left) {
      buffer.unshift(...f(e.left));
    } else {
      out.push(e.right);
    }
  }

  return out;
}

/**
 * A useful recursion pattern for processing a `Array` to produce a new `Array`,
 * often used for "chopping" up the input `Array`. Typically chop is called with some function
 * that will consume an initial prefix of the `Array` and produce a value and the rest of the `Array`.
 *
 * @@ fluent fncts.ReadonlyArray chop
 * @@ fluent fncts.Array chop
 */
export function chop<A, B>(
  as: ReadonlyArray<A>,
  f: (as: ReadonlyNonEmptyArray<A>) => readonly [B, ReadonlyArray<A>],
): ReadonlyArray<B> {
  const result: Array<B>   = [];
  let cs: ReadonlyArray<A> = as;
  while (cs.isNonEmpty()) {
    const [b, c] = f(cs);
    result.push(b);
    cs = c;
  }
  return result;
}

/**
 * @@ fluent fncts.ReadonlyArray collectWhile
 * @@ fluent fncts.Array collectWhile
 */
export function collectWhile<A, B>(as: ReadonlyArray<A>, f: (a: A) => Maybe<B>): ReadonlyArray<B> {
  const result: Array<B> = [];
  for (let i = 0; i < as.length; i++) {
    const o = f(as[i]!);
    if (o.isJust()) {
      result.push(o.value);
    } else {
      break;
    }
  }
  return result;
}

/**
 * @@ static fncts.ReadonlyArrayOps comprehension
 * @@ static fncts.ArrayOps comprehension
 */
export function comprehension<A, B, C, D, R>(
  input: [ReadonlyArray<A>, ReadonlyArray<B>, ReadonlyArray<C>, ReadonlyArray<D>],
  f: (a: A, b: B, c: C, d: D) => R,
  g?: (a: A, b: B, c: C, d: D) => boolean,
): ReadonlyArray<R>;
export function comprehension<A, B, C, R>(
  input: [ReadonlyArray<A>, ReadonlyArray<B>, ReadonlyArray<C>],
  f: (a: A, b: B, c: C) => R,
  g?: (a: A, b: B, c: C) => boolean,
): ReadonlyArray<R>;
export function comprehension<A, B, R>(
  input: [ReadonlyArray<A>, ReadonlyArray<B>],
  f: (a: A, b: B) => R,
  g?: (a: A, b: B) => boolean,
): ReadonlyArray<R>;
export function comprehension<A, R>(input: [ReadonlyArray<A>], f: (a: A) => R, g?: (a: A) => boolean): ReadonlyArray<R>;
export function comprehension<A, R>(
  input: ReadonlyArray<ReadonlyArray<A>>,
  f: (...xs: ReadonlyArray<A>) => R,
  g: (...xs: ReadonlyArray<A>) => boolean = () => true,
): ReadonlyArray<R> {
  return Eval.run(comprehensionLoop([], input, f, g));
}

function comprehensionLoop<A, R>(
  scope: ReadonlyArray<A>,
  input: ReadonlyArray<ReadonlyArray<A>>,
  f: (...xs: ReadonlyArray<A>) => R,
  g: (...xs: ReadonlyArray<A>) => boolean,
): Eval<ReadonlyArray<R>> {
  if (input.length === 0) {
    return g(...scope) ? Eval.now([f(...scope)]) : Eval.now([]);
  } else {
    return input[0]!.traverse((a) => comprehensionLoop(scope.prepend(a), input.slice(1), f, g)).map((rs) => rs.flatten);
  }
}

/**
 * @@ fluent fncts.ReadonlyArray concat
 * @@ fluent fncts.Array concat
 * @@ operator fncts.ReadonlyArray +
 * @@ operator fncts.Array +
 */
export function concat<A, B>(self: ReadonlyArray<A>, that: ReadonlyArray<B>): ReadonlyArray<A | B> {
  const lenx = self.length;
  if (lenx === 0) {
    return that;
  }
  const leny = that.length;
  if (leny === 0) {
    return self;
  }
  const r = Array<A | B>(lenx + leny);
  for (let i = 0; i < lenx; i++) {
    r[i] = self[i]!;
  }
  for (let i = 0; i < leny; i++) {
    r[i + lenx] = that[i]!;
  }
  return r;
}

/**
 * @@ fluent fncts.ReadonlyArray cross
 * @@ fluent fncts.Array cross
 */
export function cross<A, B>(self: ReadonlyArray<A>, fb: ReadonlyArray<B>): ReadonlyArray<Zipped.Make<A, B>> {
  return self.crossWith(fb, (a, b) => Zipped(a, b));
}

/**
 * @@ fluent fncts.ReadonlyArray crossWith
 * @@ fluent fncts.Array crossWith
 */
export function crossWith<A, B, C>(
  self: ReadonlyArray<A>,
  fb: ReadonlyArray<B>,
  f: (a: A, b: B) => C,
): ReadonlyArray<C> {
  return self.flatMap((a) => fb.map((b) => f(a, b)));
}

/**
 * @@ fluent fncts.ReadonlyArray deleteAt
 * @@ fluent fncts.Array deleteAt
 */
export function deleteAt<A>(as: ReadonlyArray<A>, i: number): Maybe<ReadonlyArray<A>> {
  return as.isOutOfBound(i) ? Nothing() : Just(as.unsafeDeleteAt(i));
}

/**
 * @@ fluent fncts.ReadonlyArray difference
 * @@ fluent fncts.Array difference
 */
export function difference<A>(
  self: ReadonlyArray<A>,
  ys: ReadonlyArray<A>,
  /** @@ auto */ E: P.Eq<A>,
): ReadonlyArray<A> {
  return self.filter((a) => !ys.elem(a, E));
}
/**
 * @@ fluent fncts.ReadonlyArray drop
 * @@ fluent fncts.Array drop
 */
export function drop<A>(self: ReadonlyArray<A>, n: number): ReadonlyArray<A> {
  return self.slice(n);
}

/**
 * @@ fluent fncts.ReadonlyArray dropLast
 * @@ fluent fncts.Array dropLast
 */
export function dropLast<A>(self: ReadonlyArray<A>, n: number): ReadonlyArray<A> {
  return self.slice(0, self.length - n);
}

/**
 * @@ fluent fncts.ReadonlyArray dropLastWhile
 * @@ fluent fncts.Array dropLastWhile
 */
export function dropLastWhile<A>(as: ReadonlyArray<A>, p: Predicate<A>): ReadonlyArray<A> {
  return as.slice(0, as.spanIndexRight(p) + 1);
}

/**
 * @@ fluent fncts.ReadonlyArray dropWhile
 * @@ fluent fncts.Array dropWhile
 */
export function dropWhile<A>(self: ReadonlyArray<A>, p: Predicate<A>): ReadonlyArray<A> {
  return self.slice(self.spanIndexLeft(p));
}

/**
 * Test if a value is a member of an array. Takes an `Eq<A>` as a single
 * argument which returns the function to use to search for a value of type `A` in
 * an array of type `ReadonlyArray<A>`.
 *
 * @@ fluent fncts.ReadonlyArray elem
 * @@ fluent fncts.Array elem
 */
export function elem<A>(as: ReadonlyArray<A>, a: A, /** @@ auto */ E: P.Eq<A>): boolean {
  const predicate = (element: A) => E.equals(element, a);
  const len       = as.length;
  for (let i = 0; i < len; i++) {
    if (predicate(as[i]!)) {
      return true;
    }
  }
  return false;
}

/**
 * @@ fluent fncts.ReadonlyArray every
 * @@ fluent fncts.Array every
 */
export function every<A, B extends A>(self: ReadonlyArray<A>, p: Refinement<A, B>): self is ReadonlyArray<B>;
export function every<A>(self: ReadonlyArray<A>, p: Predicate<A>): boolean;
export function every<A>(self: ReadonlyArray<A>, p: Predicate<A>): boolean {
  return self.everyWithIndex((_, a) => p(a));
}

/**
 * @@ fluent fncts.ReadonlyArray everyWithIndex
 * @@ fluent fncts.Array everyWithIndex
 */
export function everyWithIndex<A, B extends A>(
  self: ReadonlyArray<A>,
  p: RefinementWithIndex<number, A, B>,
): self is ReadonlyArray<B>;
export function everyWithIndex<A>(self: ReadonlyArray<A>, p: PredicateWithIndex<number, A>): boolean;
export function everyWithIndex<A>(self: ReadonlyArray<A>, p: PredicateWithIndex<number, A>): boolean {
  let result = true;
  let i      = 0;
  while (result && i < self.length) {
    result = p(i, self[i]!);
    i++;
  }
  return result;
}

/**
 * @@ fluent fncts.ReadonlyArray filter
 * @@ fluent fncts.Array filter
 */
export function filter<A, B extends A>(self: ReadonlyArray<A>, p: Refinement<A, B>): ReadonlyArray<B>;
export function filter<A>(self: ReadonlyArray<A>, p: Predicate<A>): ReadonlyArray<A>;
export function filter<A>(self: ReadonlyArray<A>, p: Predicate<A>): ReadonlyArray<A> {
  return self.filterWithIndex((_, a) => p(a));
}

/**
 * @@ fluent fncts.ReadonlyArray filterMap
 * @@ fluent fncts.Array filterMap
 */
export function filterMap<A, B>(self: ReadonlyArray<A>, f: (a: A) => Maybe<B>): ReadonlyArray<B> {
  return self.filterMapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.Array filterMap
 * @@ fluent fncts.ReadonlyArray filterMap
 * @@ fluent fncts.Array filterMap
 */
export function filterMapUndefined<A, B>(self: ReadonlyArray<A>, f: (a: A) => B | undefined): ReadonlyArray<B> {
  const out: Array<B> = [];
  for (let i = 0; i < self.length; i++) {
    const v = f(self[i]!);
    if (v !== undefined) {
      out.push(v);
    }
  }
  return out;
}

/**
 * @@ fluent fncts.ReadonlyArray filterMapWithIndex
 * @@ fluent fncts.Array filterMapWithIndex
 */
export function filterMapWithIndex<A, B>(fa: ReadonlyArray<A>, f: (i: number, a: A) => Maybe<B>): ReadonlyArray<B> {
  const result = [];
  for (let i = 0; i < fa.length; i++) {
    const maybeB = f(i, fa[i]!);
    if (maybeB.isJust()) {
      result.push(maybeB.value);
    }
  }
  return result;
}

/**
 * @@ fluent fncts.ReadonlyArray filterWithIndex
 * @@ fluent fncts.Array filterWithIndex
 */
export function filterWithIndex<A, B extends A>(
  self: ReadonlyArray<A>,
  p: RefinementWithIndex<number, A, B>,
): ReadonlyArray<B>;
export function filterWithIndex<A>(self: ReadonlyArray<A>, p: PredicateWithIndex<number, A>): ReadonlyArray<A>;
export function filterWithIndex<A>(self: ReadonlyArray<A>, p: PredicateWithIndex<number, A>): ReadonlyArray<A> {
  const result: Array<A> = [];
  for (let i = 0; i < self.length; i++) {
    const a = self[i]!;
    if (p(i, a)) {
      result.push(a);
    }
  }
  return result;
}

/**
 * @@ fluent fncts.ReadonlyArray find
 * @@ fluent fncts.Array find
 */
export function find<A, B extends A>(self: ReadonlyArray<A>, p: Refinement<A, B>): Maybe<B>;
export function find<A>(self: ReadonlyArray<A>, p: Predicate<A>): Maybe<A>;
export function find<A>(self: ReadonlyArray<A>, p: Predicate<A>): Maybe<A> {
  return self.findWithIndex((_, a) => p(a));
}

/**
 * @@ fluent fncts.ReadonlyArray findIndex
 * @@ fluent fncts.Array findIndex
 */
export function findIndex<A>(as: ReadonlyArray<A>, predicate: Predicate<A>): Maybe<number> {
  return as.findMapWithIndex((i, a) => (predicate(a) ? Just(i) : Nothing()));
}

/**
 * @@ fluent fncts.ReadonlyArray findLast
 * @@ fluent fncts.Array findLast
 */
export function findLast<A, B extends A>(as: ReadonlyArray<A>, p: Refinement<A, B>): Maybe<B>;
export function findLast<A>(as: ReadonlyArray<A>, p: Predicate<A>): Maybe<A>;
export function findLast<A>(as: ReadonlyArray<A>, p: Predicate<A>): Maybe<A> {
  const len = as.length;
  for (let i = len - 1; i >= 0; i--) {
    if (p(as[i]!)) {
      return Just(as[i]!);
    }
  }
  return Nothing();
}
/**
 * @@ fluent fncts.ReadonlyArray findLastIndex
 * @@ fluent fncts.Array findLastIndex
 */
export function findLastIndex<A>(self: ReadonlyArray<A>, p: Predicate<A>): Maybe<number> {
  return self.findLastMapWithIndex((i, a) => (p(a) ? Just(i) : Nothing()));
}

/**
 * @@ fluent fncts.ReadonlyArray findLastMap
 * @@ fluent fncts.Array findLastMap
 */
export function findLastMap<A, B>(as: ReadonlyArray<A>, f: (a: A) => Maybe<B>): Maybe<B> {
  return as.findLastMapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.ReadonlyArray findLastMapWithIndex
 * @@ fluent fncts.Array findLastMapWithIndex
 */
export function findLastMapWithIndex<A, B>(as: ReadonlyArray<A>, f: (i: number, a: A) => Maybe<B>): Maybe<B> {
  const len = as.length;
  for (let i = len - 1; i >= 0; i--) {
    const v = f(i, as[i]!);
    if (v.isJust()) {
      return v;
    }
  }
  return Nothing();
}
/**
 * @@ fluent fncts.ReadonlyArray findMap
 * @@ fluent fncts.Array findMap
 */
export function findMap<A, B>(as: ReadonlyArray<A>, f: (a: A) => Maybe<B>): Maybe<B> {
  return as.findMapWithIndex((_, a) => f(a));
}
/**
 * @@ fluent fncts.ReadonlyArray findMapWithIndex
 * @@ fluent fncts.Array findMapWithIndex
 */
export function findMapWithIndex<A, B>(as: ReadonlyArray<A>, f: (index: number, a: A) => Maybe<B>): Maybe<B> {
  const len = as.length;
  for (let i = 0; i < len; i++) {
    const v = f(i, as[i]!);
    if (v.isJust()) {
      return v;
    }
  }
  return Nothing();
}

/**
 * @@ fluent fncts.ReadonlyArray findWithIndex
 * @@ fluent fncts.Array findWithIndex
 */
export function findWithIndex<A, B extends A>(as: ReadonlyArray<A>, p: RefinementWithIndex<number, A, B>): Maybe<B>;
export function findWithIndex<A>(as: ReadonlyArray<A>, p: PredicateWithIndex<number, A>): Maybe<A>;
export function findWithIndex<A>(as: ReadonlyArray<A>, p: PredicateWithIndex<number, A>): Maybe<A> {
  const len = as.length;
  for (let i = 0; i < len; i++) {
    if (p(i, as[i]!)) {
      return Just(as[i]!);
    }
  }
  return Nothing();
}
/**
 * @@ fluent fncts.ReadonlyArray flatMap
 * @@ fluent fncts.Array flatMap
 */
export function flatMap<A, B>(self: ReadonlyArray<A>, f: (a: A) => ReadonlyArray<B>): ReadonlyArray<B> {
  return self.flatMapWithIndex((_, a) => f(a));
}
/**
 * @@ fluent fncts.ReadonlyArray flatMapWithIndex
 * @@ fluent fncts.Array flatMapWithIndex
 */
export function flatMapWithIndex<A, B>(
  self: ReadonlyArray<A>,
  f: (i: number, a: A) => ReadonlyArray<B>,
): ReadonlyArray<B> {
  let outLen = 0;
  const len  = self.length;
  const temp = Array<Array<B>>(len);
  for (let i = 0; i < len; i++) {
    const e   = self[i]!;
    const arr = f(i, e);
    outLen   += arr.length;
    temp[i]   = arr! as Array<B>;
  }
  const out = Array<B>(outLen);
  let start = 0;
  for (let i = 0; i < len; i++) {
    const arr = temp[i]!;
    const l   = arr.length;
    for (let j = 0; j < l; j++) {
      out[j + start] = arr[j]!;
    }
    start += l;
  }
  return out;
}

/**
 * @@ getter fncts.ReadonlyArray flatten
 * @@ getter fncts.Array flatten
 */
export function flatten<A>(self: ReadonlyArray<ReadonlyArray<A>>): ReadonlyArray<A> {
  return self.flatMap(identity);
}

/**
 * @@ fluent fncts.ReadonlyArray fold
 * @@ fluent fncts.Array fold
 */
export function fold<M>(self: ReadonlyArray<M>, /** @@ auto */ M: Monoid<M>): M {
  return self.foldLeft(M.nat, (b, a) => M.combine(b, a));
}

/**
 * @@ fluent fncts.ReadonlyArray foldLeft
 * @@ fluent fncts.Array foldLeft
 */
export function foldLeft<A, B>(self: ReadonlyArray<A>, b: B, f: (b: B, a: A) => B): B {
  return self.foldLeftWithIndex(b, (_, b, a) => f(b, a));
}

/**
 * @@ fluent fncts.ReadonlyArray foldLeftWhile
 * @@ fluent fncts.Array foldLeftWhile
 */
export function foldLeftWhile<A, B>(self: ReadonlyArray<A>, b: B, p: Predicate<B>, f: (b: B, a: A) => B): B {
  return self.foldLeftWithIndexWhile(b, p, (_, b, a) => f(b, a));
}

/**
 * @@ fluent fncts.ReadonlyArray foldLeftWithIndex
 * @@ fluent fncts.Array foldLeftWithIndex
 */
export function foldLeftWithIndex<A, B>(self: ReadonlyArray<A>, b: B, f: (i: number, b: B, a: A) => B): B {
  const len = self.length;
  let r     = b;
  for (let i = 0; i < len; i++) {
    r = f(i, r, self[i]!);
  }
  return r;
}

/**
 * @@ fluent fncts.ReadonlyArray foldLeftWithIndexWhile
 * @@ fluent fncts.Array foldLeftWithIndexWhile
 */
export function foldLeftWithIndexWhile<A, B>(
  self: ReadonlyArray<A>,
  b: B,
  p: Predicate<B>,
  f: (i: number, b: B, a: A) => B,
): B {
  let out = b;
  for (let i = 0; i < self.length && p(out); i++) {
    out = f(i, out, self[i]!);
  }
  return out;
}

/**
 * @@ fluent fncts.ReadonlyArray foldMap
 * @@ fluent fncts.Array foldMap
 */
export function foldMap<A, M>(self: ReadonlyArray<A>, f: (a: A) => M, /** @@ auto */ M: Monoid<M>): M {
  return self.foldMapWithIndex((_, a) => f(a), M);
}

/**
 * @@ fluent fncts.ReadonlyArray foldMapWithIndex
 * @@ fluent fncts.Array foldMapWithIndex
 */
export function foldMapWithIndex<A, M>(
  self: ReadonlyArray<A>,
  f: (i: number, a: A) => M,
  /** @@ auto */ M: Monoid<M>,
): M {
  return self.foldLeftWithIndex(M.nat, (i, b, a) => M.combine(b, f(i, a)));
}

/**
 * @@ fluent fncts.ReadonlyArray foldRight
 * @@ fluent fncts.Array foldRight
 */
export function foldRight<A, B>(self: ReadonlyArray<A>, b: B, f: (a: A, b: B) => B): B {
  return self.foldRightWithIndex(b, (_, a, b) => f(a, b));
}

/**
 * @@ fluent fncts.ReadonlyArray foldRighWhile
 * @@ fluent fncts.Array foldRighWhile
 */
export function foldRightWhile<A, B>(self: ReadonlyArray<A>, b: B, p: Predicate<B>, f: (a: A, b: B) => B): B {
  return self.foldRightWithIndexWhile(b, p, (_, a, b) => f(a, b));
}

/**
 * @@ fluent fncts.ReadonlyArray foldRightWithIndex
 * @@ fluent fncts.Array foldRightWithIndex
 */
export function foldRightWithIndex<A, B>(self: ReadonlyArray<A>, b: B, f: (i: number, a: A, b: B) => B): B {
  let r = b;
  for (let i = self.length - 1; i >= 0; i--) {
    r = f(i, self[i]!, r);
  }
  return r;
}

/**
 * @@ fluent fncts.ReadonlyArray foldRightWithIndexWhile
 * @@ fluent fncts.Array foldRightWithIndexWhile
 */
export function foldRightWithIndexWhile<A, B>(
  self: ReadonlyArray<A>,
  b: B,
  predicate: Predicate<B>,
  f: (i: number, a: A, b: B) => B,
): B {
  let out  = b;
  let cont = predicate(out);
  for (let i = self.length - 1; cont && i >= 0; i--) {
    out  = f(i, self[i]!, out);
    cont = predicate(out);
  }
  return out;
}

/**
 * @@ fluent fncts.ReadonlyArray forEach
 * @@ fluent fncts.Array forEach
 */
export function forEach<A, B>(self: ReadonlyArray<A>, f: (a: A) => B): void {
  return self.forEach(f);
}

/**
 * @@ static fncts.ArrayOps fromValue
 */
export function fromValue<A>(value: A): A extends Array<any> ? A : A extends ReadonlyArray<any> ? A : ReadonlyArray<A> {
  if (Array.isArray(value)) {
    return value as ReturnType<typeof fromValue<A>>;
  } else {
    return [value] as ReturnType<typeof fromValue<A>>;
  }
}

/**
 * @@ fluent fncts.ReadonlyArray get
 * @@ fluent fncts.Array get
 * @@ fluent fncts.MutableArray get
 */
export function get<A>(self: ReadonlyArray<A>, i: number): Maybe<A> {
  return self.isOutOfBound(i) ? Nothing() : Just(self[i]!);
}

/**
 * @@ fluent fncts.ReadonlyArray group
 * @@ fluent fncts.Array group
 */
export function group<A>(self: ReadonlyArray<A>, E: P.Eq<A>): ReadonlyArray<ReadonlyNonEmptyArray<A>> {
  return chop(self, (self) => {
    const h   = self[0]!;
    const out = [h];
    let i     = 1;
    for (; i < self.length; i++) {
      const a = self[i]!;
      if (E.equals(a, h)) {
        out.push(a);
      } else {
        break;
      }
    }
    return [out.unsafeAsNonEmptyArray, self.slice(i)];
  });
}

/**
 * @@ fluent fncts.ReadonlyArray groupBy
 * @@ fluent fncts.Array groupBy
 */
export function groupBy<A>(
  self: ReadonlyArray<A>,
  f: (a: A) => string,
): Readonly<Record<string, ReadonlyNonEmptyArray<A>>> {
  const out: Record<string, NonEmptyArray<A>> = {};
  for (let i = 0; i < self.length; i++) {
    const a = self[i]!;
    const k = f(a);
    if (Object.prototype.hasOwnProperty.call(out, k)) {
      out[k]!.push(a);
    } else {
      out[k] = [a];
    }
  }
  return Dictionary.get(out).map(ReadonlyNonEmptyArray.from).toRecord;
}

/**
 * @@ getter fncts.ReadonlyArray head
 * @@ getter fncts.Array head
 */
export function head<A>(self: ReadonlyArray<A>): Maybe<A> {
  return self.isNonEmpty() ? Just(self[0]) : Nothing();
}

/**
 * @@ getter fncts.ReadonlyArray init
 * @@ getter fncts.Array init
 */
export function init<A>(self: ReadonlyArray<A>): Maybe<ReadonlyArray<A>> {
  const len = self.length;
  return len === 0 ? Nothing() : Just(self.slice(0, len - 1));
}

/**
 * @@ fluent fncts.ReadonlyArray insertAt
 * @@ fluent fncts.Array insertAt
 */
export function insertAt<A>(self: ReadonlyArray<A>, i: number, a: A): Maybe<ReadonlyNonEmptyArray<A>> {
  return self.isOutOfBound(i) ? Nothing() : Just(self.unsafeInsertAt(i, a));
}

/**
 * @@ fluent fncts.ReadonlyArray intersection
 * @@ fluent fncts.Array intersection
 */
export function intersection<A>(
  self: ReadonlyArray<A>,
  that: ReadonlyArray<A>,
  /** @@ auto */ E: P.Eq<A>,
): ReadonlyArray<A> {
  return self.filter((a) => that.elem(a, E));
}

/**
 * @@ fluent fncts.ReadonlyArray intersperse
 * @@ fluent fncts.Array intersperse
 */
export function intersperse<A>(self: ReadonlyArray<A>, a: A): ReadonlyArray<A> {
  const len = self.length;
  return len === 0 ? self : self.slice(1, len).prependAll(a).prepend(self[0]!);
}

/**
 * @@ fluent fncts.Array isEmpty
 * @@ fluent fncts.ReadonlyArray isEmpty
 * @@ fluent fncts.Array isEmpty
 */
export function isEmpty<A>(self: ReadonlyArray<A>): boolean {
  return self.length === 0;
}

/**
 * @@ fluent fncts.Array isNonEmpty
 * @@ fluent fncts.ReadonlyArray isNonEmpty
 * @@ fluent fncts.Array isNonEmpty
 */
export function isNonEmpty<A>(self: ReadonlyArray<A>): self is ReadonlyNonEmptyArray<A> {
  return self.length > 0;
}

/**
 * @@ fluent fncts.ReadonlyArray isOutOfBound
 * @@ fluent fncts.Array isOutOfBound
 */
export function isOutOfBound<A>(self: ReadonlyArray<A>, i: number): boolean {
  return i < 0 || i >= self.length;
}

/**
 * @@ fluent fncts.ReadonlyArray join
 * @@ fluent fncts.Array join
 */
export function join(self: ReadonlyArray<string>, separator: string): string {
  return self.join(separator);
}

/**
 * @@ getter fncts.ReadonlyArray last
 * @@ getter fncts.Array last
 */
export function last<A>(self: ReadonlyArray<A>): Maybe<A> {
  return self.get(self.length - 1);
}

/**
 * @@ getter fncts.ReadonlyArray lefts
 * @@ getter fncts.Array lefts
 */
export function lefts<E, A>(self: ReadonlyArray<Either<E, A>>): ReadonlyArray<E> {
  const ls: Array<E> = [];
  for (let i = 0; i < self.length; i++) {
    const a = self[i]!;
    Either.concrete(a);
    if (a._tag === EitherTag.Left) {
      ls.push(a.left);
    }
  }
  return ls;
}

/**
 * @@ getter fncts.ReadonlyArray length
 * @@ getter fncts.Array length
 */
export function length<A>(self: ReadonlyArray<A>): number {
  return self.length;
}

/**
 * @@ fluent fncts.ReadonlyArray map
 * @@ fluent fncts.Array map
 */
export function map<A, B>(self: ReadonlyArray<A>, f: (a: A) => B): ReadonlyArray<B> {
  return self.mapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.ReadonlyArray mapAccum
 * @@ fluent fncts.Array mapAccum
 */
export function mapAccum<A, S, B>(
  self: ReadonlyArray<A>,
  s: S,
  f: (s: S, a: A) => readonly [B, S],
): readonly [ReadonlyArray<B>, S] {
  const bs  = Array<B>(self.length);
  let state = s;
  for (let i = 0; i < self.length; i++) {
    const result = f(state, self[i]!);
    bs[i]        = result[0];
    state        = result[1];
  }
  return [bs, state];
}

/**
 * @@ fluent fncts.ReadonlyArray mapWithIndex
 * @@ fluent fncts.Array mapWithIndex
 */
export function mapWithIndex<A, B>(self: ReadonlyArray<A>, f: (i: number, a: A) => B): ReadonlyArray<B> {
  const len = self.length;
  const bs  = Array<B>(len);
  for (let i = 0; i < len; i++) {
    bs[i] = f(i, self[i]!);
  }
  return bs;
}

/**
 * @@ fluent fncts.ReadonlyArray modifyAt
 * @@ fluent fncts.Array modifyAt
 */
export function modifyAt<A>(self: ReadonlyArray<A>, i: number, f: (a: A) => A): Maybe<ReadonlyArray<A>> {
  return self.isOutOfBound(i) ? Nothing() : Just(self.unsafeModifyAt(i, f));
}

/**
 * @@ getter fncts.ReadonlyArray mutableClone
 * @@ getter fncts.Array mutableClone
 */
export function mutableClone<A>(self: ReadonlyArray<A>): Array<A> {
  return self.slice(0);
}

/**
 * @@ fluent fncts.ReadonlyArray mutate
 * @@ fluent fncts.Array mutate
 */
export function mutate<A>(self: ReadonlyArray<A>, f: (self: Array<A>) => void): ReadonlyArray<A> {
  const mut = mutableClone(self);
  f(mut);
  return mut;
}

/**
 * @@ fluent fncts.ReadonlyArray partition
 * @@ fluent fncts.Array partition
 */
export function partition<A, B extends A>(
  self: ReadonlyArray<A>,
  p: Refinement<A, B>,
): readonly [ReadonlyArray<A>, ReadonlyArray<B>];
export function partition<A>(self: ReadonlyArray<A>, p: Predicate<A>): readonly [ReadonlyArray<A>, ReadonlyArray<A>];
export function partition<A>(self: ReadonlyArray<A>, p: Predicate<A>): readonly [ReadonlyArray<A>, ReadonlyArray<A>] {
  return self.partitionWithIndex((_, a) => p(a));
}

/**
 * @@ fluent fncts.ReadonlyArray partitionMap
 * @@ fluent fncts.Array partitionMap
 */
export function partitionMap<A, B, C>(
  self: ReadonlyArray<A>,
  f: (a: A) => Either<B, C>,
): readonly [ReadonlyArray<B>, ReadonlyArray<C>] {
  return self.partitionMapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.ReadonlyArray partitionMapWithIndex
 * @@ fluent fncts.Array partitionMapWithIndex
 */
export function partitionMapWithIndex<A, B, C>(
  self: ReadonlyArray<A>,
  f: (i: number, a: A) => Either<B, C>,
): readonly [ReadonlyArray<B>, ReadonlyArray<C>] {
  const left  = [] as Array<B>;
  const right = [] as Array<C>;
  for (let i = 0; i < self.length; i++) {
    const ea = f(i, self[i]!);
    Either.concrete(ea);
    switch (ea._tag) {
      case EitherTag.Left:
        left.push(ea.left);
        break;
      case EitherTag.Right:
        right.push(ea.right);
        break;
    }
  }
  return [left, right];
}

/**
 * @@ fluent fncts.ReadonlyArray partitionWithIndex
 * @@ fluent fncts.Array partitionWithIndex
 */
export function partitionWithIndex<A, B extends A>(
  self: ReadonlyArray<A>,
  p: RefinementWithIndex<number, A, B>,
): readonly [ReadonlyArray<A>, ReadonlyArray<B>];
export function partitionWithIndex<A>(
  self: ReadonlyArray<A>,
  p: PredicateWithIndex<number, A>,
): readonly [ReadonlyArray<A>, ReadonlyArray<A>];
export function partitionWithIndex<A>(
  self: ReadonlyArray<A>,
  p: PredicateWithIndex<number, A>,
): readonly [ReadonlyArray<A>, ReadonlyArray<A>] {
  const left: Array<A>  = [];
  const right: Array<A> = [];
  for (let i = 0; i < self.length; i++) {
    const a = self[i]!;
    if (p(i, a)) {
      right.push(a);
    } else {
      left.push(a);
    }
  }
  return [left, right];
}

/**
 * @@ fluent fncts.ReadonlyArray prepend
 * @@ fluent fncts.Array prepend
 */
export function prepend<A, B>(self: ReadonlyArray<A>, head: B): ReadonlyArray<A | B> {
  const len = self.length;
  const out = Array<A | B>(len + 1);
  out[0]    = head;
  for (let i = 0; i < len; i++) {
    out[i + 1] = self[i]!;
  }
  return out;
}

/**
 * @@ fluent fncts.ReadonlyArray prependAll
 * @@ fluent fncts.Array prependAll
 */
export function prependAll<A>(self: ReadonlyArray<A>, a: A): ReadonlyArray<A> {
  const out: Array<A> = [];
  for (let i = 0; i < self.length; i++) {
    out.push(a, self[i]!);
  }
  return out;
}

/**
 * @@ getter fncts.ReadonlyArray reverse
 * @@ getter fncts.Array reverse
 */
export function reverse<A>(self: ReadonlyArray<A>): ReadonlyArray<A> {
  if (self.isEmpty()) {
    return self;
  } else if (self.length === 1) {
    return [self[0]!];
  } else {
    const out = Array<A>(self.length);
    for (let j = 0, i = self.length - 1; i >= 0; i--, j++) {
      out[j] = self[i]!;
    }
    return out;
  }
}

/**
 * @@ getter fncts.ReadonlyArray rights
 * @@ getter fncts.Array rights
 */
export function rights<E, A>(self: ReadonlyArray<Either<E, A>>): ReadonlyArray<A> {
  const rs: Array<A> = [];
  for (let i = 0; i < self.length; i++) {
    const a = self[i]!;
    Either.concrete(a);
    if (a._tag === EitherTag.Right) {
      rs.push(a.right);
    }
  }
  return rs;
}

/**
 * @@ fluent fncts.ReadonlyArray rotate
 * @@ fluent fncts.Array rotate
 */
export function rotate<A>(self: ReadonlyArray<A>, n: number): ReadonlyArray<A> {
  const len = self.length;
  if (n === 0 || len <= 1 || len === Math.abs(n)) {
    return self;
  } else if (n < 0) {
    return self.rotate(len + n);
  } else {
    return self.slice(-n).concat(self.slice(0, len - n));
  }
}

/**
 * @@ fluent fncts.ReadonlyArray scanLeft
 * @@ fluent fncts.Array scanLeft
 */
export function scanLeft<A, B>(self: ReadonlyArray<A>, b: B, f: (b: B, a: A) => B): ReadonlyArray<B> {
  const l = self.length;
  const r = Array(l + 1);
  r[0]    = b;
  for (let i = 0; i < l; i++) {
    r[i + 1] = f(r[i]!, self[i]!);
  }
  return r;
}

/**
 * @@ fluent fncts.ReadonlyArray scanRight
 * @@ fluent fncts.Array scanRight
 */
export function scanRight<A, B>(self: ReadonlyArray<A>, b: B, f: (a: A, b: B) => B): ReadonlyArray<B> {
  const l = self.length;
  const r = Array(l + 1);
  r[l]    = b;
  for (let i = l - 1; i >= 0; i--) {
    r[i] = f(self[i]!, r[i + 1]!);
  }
  return r;
}

/**
 * @@ fluent fncts.ReadonlyArray some
 * @@ fluent fncts.Array some
 */
export function some<A>(self: ReadonlyArray<A>, p: Predicate<A>): self is ReadonlyNonEmptyArray<A> {
  let result = false;
  let i      = 0;
  while (!result && i < self.length) {
    result = p(self[i]!);
    i++;
  }
  return result;
}

/**
 * @@ fluent fncts.ReadonlyArray sort
 */
export function sort<A>(self: ReadonlyArray<A>, /** @@ auto */ O: P.Ord<A>): ReadonlyArray<A> {
  return self.isEmpty() || self.length === 1 ? self : self.slice().sort((a, b) => O.compare(a, b));
}

/**
 * @@ fluent fncts.ReadonlyArray sortBy
 */
export function sortBy<A>(self: ReadonlyArray<A>, Os: ReadonlyArray<P.Ord<A>>): ReadonlyArray<A> {
  return self.sort(Os.fold(P.Ord.getMonoid()));
}

/**
 * @@ fluent fncts.ReadonlyArray spanIndexLeft
 * @@ fluent fncts.Array spanIndexLeft
 */
export function spanIndexLeft<A>(self: ReadonlyArray<A>, p: Predicate<A>): number {
  const l = self.length;
  let i   = 0;
  for (; i < l; i++) {
    if (!p(self[i]!)) {
      break;
    }
  }
  return i;
}
/**
 * @@ fluent fncts.ReadonlyArray spanIndexRight
 * @@ fluent fncts.Array spanIndexRight
 */
export function spanIndexRight<A>(as: ReadonlyArray<A>, predicate: Predicate<A>): number {
  let i = as.length - 1;
  for (; i >= 0; i--) {
    if (!predicate(as[i]!)) {
      break;
    }
  }
  return i;
}
/**
 * @@ fluent fncts.ReadonlyArray spanLeft
 * @@ fluent fncts.Array spanLeft
 */
export function spanLeft<A, B extends A>(
  self: ReadonlyArray<A>,
  p: Refinement<A, B>,
): readonly [ReadonlyArray<B>, ReadonlyArray<A>];
export function spanLeft<A>(self: ReadonlyArray<A>, p: Predicate<A>): readonly [ReadonlyArray<A>, ReadonlyArray<A>];
export function spanLeft<A>(self: ReadonlyArray<A>, p: Predicate<A>): readonly [ReadonlyArray<A>, ReadonlyArray<A>] {
  const i    = self.spanIndexLeft(p);
  const init = Array<A>(i);
  for (let j = 0; j < i; j++) {
    init[j] = self[j]!;
  }
  const l    = self.length;
  const rest = Array<A>(l - i);
  for (let j = i; j < l; j++) {
    rest[j - i] = self[j]!;
  }
  return [init, rest];
}
/**
 * @@ fluent fncts.ReadonlyArray spanRight
 * @@ fluent fncts.Array spanRight
 */
export function spanRight<A, B extends A>(
  self: ReadonlyArray<A>,
  p: Refinement<A, B>,
): readonly [ReadonlyArray<A>, ReadonlyArray<B>];
export function spanRight<A>(self: ReadonlyArray<A>, p: Predicate<A>): readonly [ReadonlyArray<A>, ReadonlyArray<A>];
export function spanRight<A>(self: ReadonlyArray<A>, p: Predicate<A>): readonly [ReadonlyArray<A>, ReadonlyArray<A>] {
  const i    = self.spanIndexRight(p);
  const l    = self.length;
  const tail = Array<A>(l - i - 1);
  for (let j = l - 1; j > i; j--) {
    tail[j - i - 1] = self[j]!;
  }
  const rest = Array<A>(i);
  for (let j = i; j >= 0; j--) {
    rest[j] = self[j]!;
  }
  return [rest, tail];
}

/**
 * @@ getter fncts.ReadonlyArray tail
 * @@ getter fncts.Array tail
 */
export function tail<A>(self: ReadonlyArray<A>): Maybe<ReadonlyArray<A>> {
  return self.isNonEmpty() ? Just(self.slice(1)) : Nothing();
}

/**
 * @@ fluent fncts.ReadonlyArray take
 * @@ fluent fncts.Array take
 */
export function take<A>(self: ReadonlyArray<A>, n: number): ReadonlyArray<A> {
  return self.slice(0, n);
}

/**
 * @@ fluent fncts.ReadonlyArray takeLast
 * @@ fluent fncts.Array takeLast
 */
export function takeLast<A>(as: ReadonlyArray<A>, n: number): ReadonlyArray<A> {
  return isEmpty(as) ? [] : as.slice(-n);
}

/**
 * @@ fluent fncts.ReadonlyArray takeWhile
 * @@ fluent fncts.Array takeWhile
 */
export function takeWhile<A, B extends A>(self: ReadonlyArray<A>, p: Refinement<A, B>): ReadonlyArray<B>;
export function takeWhile<A>(self: ReadonlyArray<A>, p: Predicate<A>): ReadonlyArray<A>;
export function takeWhile<A>(self: ReadonlyArray<A>, p: Predicate<A>): ReadonlyArray<A> {
  const i    = self.spanIndexLeft(p);
  const init = Array<A>(i);
  for (let j = 0; j < i; j++) {
    init[j] = self[j]!;
  }
  return init;
}

/**
 * @@ fluent fncts.ReadonlyArray traverse
 * @@ fluent fncts.Array traverse
 */
export function traverse_<A, G extends Kind<Out<_>>, B>(
  self: ReadonlyArray<A>,
  f: (a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<ReadonlyArray<B>> {
  return self.traverseWithIndex((_, a) => f(a), G);
}

/**
 * @@ fluent fncts.ReadonlyArray traverseWithIndex
 * @@ fluent fncts.Array traverseWithIndex
 */
export function traverseWithIndex_<A, G extends Kind<Out<_>>, B>(
  self: ReadonlyArray<A>,
  f: (i: number, a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<ReadonlyArray<B>> {
  return self.foldLeftWithIndex(G.pure(Array.empty()), (i, fbs, a) => fbs.zipWith(f(i, a), (bs, b) => bs.append(b)));
}

export const traverseWithIndex: P.TraversableWithIndex<ReadonlyArray, number>["traverseWithIndex"] = traverseWithIndex_;

export const traverse: P.Traversable<ReadonlyArray>["traverse"] = traverse_;

/**
 * @@ fluent fncts.ReadonlyArray union
 * @@ fluent fncts.Array union
 */
export function union<A>(self: ReadonlyArray<A>, that: ReadonlyArray<A>, /** @@ auto */ E: P.Eq<A>): ReadonlyArray<A> {
  return self.concat(that.filter((a) => !self.elem(a, E)));
}

/**
 * @@ fluent fncts.ReadonlyArray uniq
 * @@ fluent fncts.Array uniq
 */
export function uniq<A>(self: ReadonlyArray<A>, /** @@ auto */ E: P.Eq<A>): ReadonlyArray<A> {
  if (self.length === 1) {
    return self;
  }
  const out = [] as Array<A>;
  const len = self.length;
  for (let i = 0; i < len; i++) {
    const a = self[i]!;
    if (!out.elem(a, E)) {
      out.push(a);
    }
  }
  return out;
}

/**
 * @@ getter fncts.ReadonlyArray unprepend
 * @@ getter fncts.Array unprepend
 */
export function unprepend<A>(self: ReadonlyArray<A>): Maybe<readonly [A, ReadonlyArray<A>]> {
  return self.isNonEmpty() ? Just([self[0]!, self.slice(1)]) : Nothing();
}

/**
 * @@ getter fncts.ReadonlyArray unsafeAsMutable
 * @@ getter fncts.Array unsafeAsMutable
 * @@ macro identity
 */
export function unsafeAsMutable<A>(self: ReadonlyArray<A>): Array<A> {
  return self as Array<A>;
}

/**
 * @@ fluent fncts.ReadonlyArray unsafeDeleteAt
 * @@ fluent fncts.Array unsafeDeleteAt
 */
export function unsafeDeleteAt<A>(self: ReadonlyArray<A>, i: number): ReadonlyArray<A> {
  return self.mutate((xs) => {
    xs.splice(i, 1);
  });
}

/**
 * @@ fluent fncts.ReadonlyArray unsafeInsertAt
 * @@ fluent fncts.Array unsafeInsertAt
 */
export function unsafeInsertAt<A>(as: ReadonlyArray<A>, i: number, a: A): ReadonlyNonEmptyArray<A> {
  return as.mutate((xs) => {
    xs.splice(i, 0, a);
  }) as unknown as ReadonlyNonEmptyArray<A>;
}

/**
 * @@ fluent fncts.ReadonlyArray unsafeModifyAt
 * @@ fluent fncts.Array unsafeModifyAt
 */
export function unsafeModifyAt<A>(as: ReadonlyArray<A>, i: number, f: (a: A) => A): ReadonlyArray<A> {
  const next = f(as[i]!);
  if (as[i] === next) {
    return as;
  }
  return as.mutate((xs) => {
    xs[i] = next;
  });
}

/**
 * @@ fluent fncts.ReadonlyArray unsafeUpdateAt
 * @@ fluent fncts.Array unsafeUpdateAt
 */
export function unsafeUpdateAt<A>(as: ReadonlyArray<A>, i: number, a: A): ReadonlyArray<A> {
  if (as[i] === a) {
    return as;
  } else {
    return as.mutate((xs) => {
      xs[i] = a;
    });
  }
}

/**
 * @@ getter fncts.ReadonlyArray unzip
 * @@ getter fncts.Array unzip
 */
export function unzip<A, B>(self: ReadonlyArray<readonly [A, B]>): readonly [ReadonlyArray<A>, ReadonlyArray<B>] {
  const fa = Array<A>(self.length);
  const fb = Array<B>(self.length);

  for (let i = 0; i < self.length; i++) {
    fa[i] = self[i]![0]!;
    fb[i] = self[i]![1]!;
  }

  return [fa, fb];
}

/**
 * @@ fluent fncts.ReadonlyArray updateAt
 * @@ fluent fncts.Array updateAt
 */
export function updateAt<A>(as: ReadonlyArray<A>, i: number, a: A): Maybe<ReadonlyArray<A>> {
  return as.isOutOfBound(i) ? Nothing() : Just(as.unsafeUpdateAt(i, a));
}

/**
 * @@ fluent fncts.ReadonlyArray wilt
 * @@ fluent fncts.Array wilt
 */
export function wilt_<A, G extends Kind<Out<_>>, B, B2>(
  self: ReadonlyArray<A>,
  f: (a: A) => G<Either<B, B2>>,
  /** @@ auto */ G: P.Applicative<G>,
): G<readonly [ReadonlyArray<B>, ReadonlyArray<B2>]> {
  return self.wiltWithIndex((_, a) => f(a), G);
}

/**
 * @@ fluent fncts.ReadonlyArray wiltWithIndex
 * @@ fluent fncts.Array wiltWithIndex
 */
export function wiltWithIndex_<A, G extends Kind<Out<_>>, B, B2>(
  self: ReadonlyArray<A>,
  f: (i: number, a: A) => G<Either<B, B2>>,
  /** @@ auto */ G: P.Applicative<G>,
): G<readonly [ReadonlyArray<B>, ReadonlyArray<B2>]> {
  return self.foldLeftWithIndex(G.pure([[] as Array<B>, [] as Array<B2>] as const), (i, fbs, a) =>
    f(i, a).zipWith(fbs, (eb, r) =>
      eb.match(
        (b1) => {
          r[0].push(b1);
          return r;
        },
        (b2) => {
          r[1].push(b2);
          return r;
        },
      ),
    ),
  );
}

/**
 * @@ fluent fncts.ReadonlyArray wither
 * @@ fluent fncts.Array wither
 */
export function wither_<A, G extends Kind<Out<_>>, B>(
  self: ReadonlyArray<A>,
  f: (a: A) => G<Maybe<B>>,
  /** @@ auto */ G: P.Applicative<G>,
): G<ReadonlyArray<B>> {
  return self.witherWithIndex((_, a) => f(a), G);
}

/**
 * @@ fluent fncts.ReadonlyArray witherWithIndex
 * @@ fluent fncts.Array witherWithIndex
 */
export function witherWithIndex_<A, G extends Kind<Out<_>>, B>(
  self: ReadonlyArray<A>,
  f: (i: number, a: A) => G<Maybe<B>>,
  /** @@ auto */ G: P.Applicative<G>,
): G<ReadonlyArray<B>> {
  return self
    .foldLeftWithIndex(G.pure([] as Array<B>), (i, b, a) =>
      f(i, a).zipWith(b, (maybeB, bs) => {
        if (maybeB.isJust()) {
          bs.push(maybeB.value);
        }
        return bs;
      }),
    )
    .map((bs): ReadonlyArray<B> => bs);
}

export const wiltWithIndex: P.WitherableWithIndex<ReadonlyArray, number>["wiltWithIndex"] = wiltWithIndex_;

export const wilt: P.WitherableWithIndex<ReadonlyArray, number>["wilt"] = wilt_;

export const witherWithIndex: P.WitherableWithIndex<ReadonlyArray, number>["witherWithIndex"] = witherWithIndex_;

export const wither: P.Witherable<ReadonlyArray>["wither"] = wither_;

/**
 * @@ getter fncts.Array toIterable
 * @@ getter fncts.ReadonlyArray toIterable
 * @@ getter fncts.Array toIterable
 * @@ macro identity
 */
export function toIterable<A>(self: ReadonlyArray<A>): Iterable<A> {
  return self;
}

/**
 * @@ fluent fncts.ReadonlyArray zip
 * @@ fluent fncts.Array zip
 */
export function zip<A, B>(self: ReadonlyArray<A>, that: ReadonlyArray<B>): ReadonlyArray<readonly [A, B]> {
  return self.zipWith(that, tuple);
}

/**
 * @@ fluent fncts.ReadonlyArray zipWith
 * @@ fluent fncts.Array zipWith
 */
export function zipWith<A, B, C>(self: ReadonlyArray<A>, fb: ReadonlyArray<B>, f: (a: A, b: B) => C): ReadonlyArray<C> {
  const len = Math.min(self.length, fb.length);
  const fc  = Array<C>(len);
  for (let i = 0; i < len; i++) {
    fc[i] = f(self[i]!, fb[i]!);
  }
  return fc;
}
