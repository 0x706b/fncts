import { allocWithHead } from "@fncts/base/collection/immutable/ReadonlyNonEmptyArray/constructors";
import { identity } from "@fncts/base/data/function";
import * as P from "@fncts/base/typeclass";

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray ap
 */
export function ap_<B, A>(
  self: ReadonlyNonEmptyArray<(a: A) => B>,
  fa: ReadonlyNonEmptyArray<A>,
): ReadonlyNonEmptyArray<B> {
  return self.flatMap((f) => fa.map((a) => f(a))) as unknown as ReadonlyNonEmptyArray<B>;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray append
 */
export function append<A, B>(self: ReadonlyNonEmptyArray<A>, last: B): ReadonlyNonEmptyArray<A | B> {
  const len = self.length;
  const r   = Array<A | B>(len + 1);
  r[len]    = last;
  for (let i = 0; i < len; i++) {
    r[i] = self[i]!;
  }
  return r as unknown as ReadonlyNonEmptyArray<A | B>;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray align
 */
export function align<A, B>(
  self: ReadonlyNonEmptyArray<A>,
  fb: ReadonlyNonEmptyArray<B>,
): ReadonlyNonEmptyArray<These<A, B>> {
  return self.alignWith(fb, identity);
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray alignWith
 */
export function alignWith<A, B, C>(
  self: ReadonlyNonEmptyArray<A>,
  fb: ReadonlyNonEmptyArray<B>,
  f: (_: These<A, B>) => C,
): ReadonlyNonEmptyArray<C> {
  const minlen = Math.min(self.length, fb.length);
  const maxlen = Math.max(self.length, fb.length);
  const ret    = allocWithHead(f(These.both(self.head, fb.head)), maxlen);
  for (let i = 1; i < minlen; i++) {
    ret[i] = f(These.both(self[i]!, fb[i]!));
  }
  if (minlen === maxlen) {
    return ret;
  } else if (self.length > fb.length) {
    for (let i = minlen; i < maxlen; i++) {
      ret[i] = f(These.left(self[i]!));
    }
  } else {
    for (let i = minlen; i < maxlen; i++) {
      ret[i] = f(These.right(fb[i]!));
    }
  }
  return ret;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray flatMap
 * @@ fluent fncts.ReadonlyNonEmptyArray flatMap1
 */
export function flatMap<A, B>(
  self: ReadonlyNonEmptyArray<A>,
  f: (a: A) => ReadonlyNonEmptyArray<B>,
): ReadonlyNonEmptyArray<B> {
  return self.flatMapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray flatMapWithIndex
 */
export function flatMapWithIndex<A, B>(
  self: ReadonlyNonEmptyArray<A>,
  f: (i: number, a: A) => ReadonlyNonEmptyArray<B>,
): ReadonlyNonEmptyArray<B> {
  let outLen = 1;
  const len  = self.length;
  const temp = allocWithHead(f(0, self[0]), len);
  for (let i = 1; i < len; i++) {
    const e   = self[i]!;
    const arr = f(i, e);
    outLen   += arr.length;
    temp[i]   = arr;
  }
  const out  = Array(outLen);
  const out0 = temp[0];
  const len0 = temp[0].length;
  for (let j = 0; j < len0; j++) {
    out[j] = out0[j]!;
  }
  let start = temp[0].length;
  for (let i = 1; i < len; i++) {
    const arr = temp[i]!;
    const l   = arr.length;
    for (let j = 0; j < l; j++) {
      out[j + start] = arr[j]!;
    }
    start += l;
  }
  return out.unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray chop
 */
export function chop<A, B>(
  self: ReadonlyNonEmptyArray<A>,
  f: (as: ReadonlyNonEmptyArray<A>) => readonly [B, ReadonlyArray<A>],
): ReadonlyNonEmptyArray<B> {
  const [b, rest] = f(self);
  const result    = [b];
  let next        = rest;
  while (next.isNonEmpty()) {
    const [b, c] = f(next);
    result.push(b);
    next = c;
  }
  return result.unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray chunksOf
 */
export function chunksOf<A>(
  self: ReadonlyNonEmptyArray<A>,
  n: number,
): ReadonlyNonEmptyArray<ReadonlyNonEmptyArray<A>> {
  return self.chop((as) => as.splitAt(n));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray concat
 */
export function concat<A, B>(self: ReadonlyNonEmptyArray<A>, that: ReadonlyArray<B>): ReadonlyNonEmptyArray<A | B> {
  const leny = that.length;
  if (leny === 0) {
    return self;
  }
  const lenx = self.length;
  const r    = Array<A | B>(lenx + leny);
  for (let i = 0; i < lenx; i++) {
    r[i] = self[i]!;
  }
  for (let i = 0; i < leny; i++) {
    r[i + lenx] = that[i]!;
  }
  return r.unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray crossWith
 */
export function crossWith<A, B, C>(
  self: ReadonlyNonEmptyArray<A>,
  fb: ReadonlyNonEmptyArray<B>,
  f: (a: A, b: B) => C,
): ReadonlyNonEmptyArray<C> {
  return self.flatMap((a) => fb.map((b) => f(a, b))).unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray cross
 */
export function cross<A, B>(
  self: ReadonlyNonEmptyArray<A>,
  fb: ReadonlyNonEmptyArray<B>,
): ReadonlyNonEmptyArray<Zipped.Make<A, B>> {
  return self.crossWith(fb, (a, b) => Zipped(a, b));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray elem
 */
export function elem<A>(self: ReadonlyNonEmptyArray<A>, a: A, /** @@ auto */ E: P.Eq<A>): boolean {
  const p   = (element: A) => E.equals(a, element);
  const len = self.length;
  for (let i = 0; i < len; i++) {
    if (p(self[i]!)) {
      return true;
    }
  }
  return false;
}

/**
 * @@ getter fncts.ReadonlyNonEmptyArray flatten
 */
export function flatten<A>(self: ReadonlyNonEmptyArray<ReadonlyNonEmptyArray<A>>): ReadonlyNonEmptyArray<A> {
  return self.flatMap(identity).unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray fold
 */
export function fold<A>(self: ReadonlyNonEmptyArray<A>, /** @@ auto */ S: P.Semigroup<A>): A {
  return self.slice(1).foldLeft(self[0], (b, a) => S.combine(b, a));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray foldLeft
 */
export function foldLeft<A, B>(self: ReadonlyNonEmptyArray<A>, b: B, f: (b: B, a: A) => B): B {
  return self.foldLeftWithIndex(b, (_, b, a) => f(b, a));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray foldLeftWithIndex
 */
export function foldLeftWithIndex<A, B>(self: ReadonlyNonEmptyArray<A>, b: B, f: (i: number, b: B, a: A) => B): B {
  const len = self.length;
  let r     = b;
  for (let i = 0; i < len; i++) {
    r = f(i, r, self[i]!);
  }
  return r;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray foldMapWithIndex
 */
export function foldMapWithIndex<A, M>(
  self: ReadonlyNonEmptyArray<A>,
  f: (i: number, a: A) => M,
  /** @@ auto */ M: P.Monoid<M>,
): M {
  return self.foldLeftWithIndex(M.nat, (i, b, a) => M.combine(b, f(i, a)));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray foldMap
 */
export function foldMap<A, M>(self: ReadonlyNonEmptyArray<A>, f: (a: A) => M, /** @@ auto */ M: P.Monoid<M>): M {
  return self.foldMapWithIndex((_, a) => f(a), M);
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray foldRight
 */
export function foldRight<A, B>(self: ReadonlyNonEmptyArray<A>, b: B, f: (a: A, b: B) => B): B {
  return self.foldRightWithIndex(b, (_, a, b) => f(a, b));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray foldRightWithIndex
 */
export function foldRightWithIndex<A, B>(self: ReadonlyNonEmptyArray<A>, b: B, f: (i: number, a: A, b: B) => B): B {
  let r = b;
  for (let i = self.length - 1; i >= 0; i--) {
    r = f(i, self[i]!, r);
  }
  return r;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray group
 */
export function group<A>(
  self: ReadonlyNonEmptyArray<A>,
  /** @@ auto */ E: P.Eq<A>,
): ReadonlyNonEmptyArray<ReadonlyNonEmptyArray<A>> {
  return self.chop((as) => {
    const h   = as[0];
    const out = [h];
    let i     = 1;
    for (; i < as.length; i++) {
      const a = as[i]!;
      if (E.equals(a, h)) {
        out.push(a);
      } else {
        break;
      }
    }
    return [out.unsafeAsNonEmptyArray, as.slice(i)];
  });
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray groupSort
 */
export function groupSort<A>(
  as: ReadonlyNonEmptyArray<A>,
  /** @@ auto */ O: P.Ord<A>,
): ReadonlyNonEmptyArray<ReadonlyNonEmptyArray<A>> {
  return as.sort(O).group(O);
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray isOutOfBound
 */
export function isOutOfBound<A>(as: ReadonlyNonEmptyArray<A>, i: number): boolean {
  return i < 0 || i >= as.length;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray map
 */
export function map<A, B>(self: ReadonlyNonEmptyArray<A>, f: (a: A) => B): ReadonlyNonEmptyArray<B> {
  return self.mapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray mapWithIndex
 */
export function mapWithIndex<A, B>(
  self: ReadonlyNonEmptyArray<A>,
  f: (i: number, a: A) => B,
): ReadonlyNonEmptyArray<B> {
  const out = allocWithHead(f(0, self[0]), self.length);
  for (let i = 1; i < self.length; i++) {
    out[i] = f(i, self[i]!);
  }
  return out;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray max
 */
export function max<A>(self: ReadonlyNonEmptyArray<A>, /** @@ auto */ O: P.Ord<A>): A {
  const S            = P.Semigroup.max(O);
  const [head, tail] = self.unprepend;
  return tail.isNonEmpty() ? tail.foldLeft(head, (b, a) => S.combine(b, a)) : head;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray min
 */
export function min<A>(self: ReadonlyNonEmptyArray<A>, /** @@ auto */ O: P.Ord<A>): A {
  const S            = P.Semigroup.min(O);
  const [head, tail] = self.unprepend;
  return tail.isNonEmpty() ? tail.foldLeft(head, (b, a) => S.combine(b, a)) : head;
}

/**
 * @@ getter fncts.ReadonlyNonEmptyArray mutableClone
 */
export function mutableClone<A>(as: ReadonlyNonEmptyArray<A>): ReadonlyNonEmptyArray<A> {
  return as.slice(0).unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray prepend
 */
export function prepend<A, B>(self: ReadonlyNonEmptyArray<A>, head: B): ReadonlyNonEmptyArray<A | B> {
  const len = self.length;
  const out = Array<A | B>(len + 1);
  out[0]    = head;
  for (let i = 0; i < len; i++) {
    out[i + 1] = self[i]!;
  }
  return out as unknown as ReadonlyNonEmptyArray<A | B>;
}

/**
 * @@ getter fncts.ReadonlyNonEmptyArray reverse
 */
export function reverse<A>(self: ReadonlyNonEmptyArray<A>): ReadonlyNonEmptyArray<A> {
  if (self.length === 1) {
    return self;
  }
  const out = allocWithHead(self[self.length - 1]!, self.length);
  for (let j = 1, i = self.length - 2; i >= 0; i--, j++) {
    out[j] = self[i]!;
  }
  return out.unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray splitAt
 */
export function splitAt<A>(
  self: ReadonlyNonEmptyArray<A>,
  n: number,
): readonly [ReadonlyNonEmptyArray<A>, ReadonlyArray<A>] {
  const m = Math.max(1, n);
  return m >= self.length ? [self, Array.empty()] : [self.slice(0, m).unsafeAsNonEmptyArray, self.slice(m)];
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray sort
 */
export function sort<A>(self: ReadonlyNonEmptyArray<A>, /** @@ auto */ O: P.Ord<A>): ReadonlyNonEmptyArray<A> {
  return self.length === 1
    ? self
    : self.slice().sort((first, second) => O.compare(first, second)).unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray traverseWithIndex
 */
export function _traverseWithIndex<A, G extends Kind<Out<_>>, B>(
  self: ReadonlyNonEmptyArray<A>,
  f: (i: number, a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<ReadonlyNonEmptyArray<B>> {
  return self.tail.foldLeftWithIndex(
    f(0, self.head).map((b) => [b].unsafeAsNonEmptyArray),
    (i, fbs, a) => fbs.zipWith(f(i + 1, a), (bs, b) => bs.append(b)),
  );
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray traverse
 */
export function _traverse<A, G extends Kind<Out<_>>, B>(
  self: ReadonlyNonEmptyArray<A>,
  f: (a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<ReadonlyNonEmptyArray<B>> {
  return self.traverseWithIndex((_, a) => f(a), G);
}

export const traverseWithIndex: P.TraversableWithIndex<ReadonlyNonEmptyArray, number>["traverseWithIndex"] =
  _traverseWithIndex;

export const traverse: P.Traversable<ReadonlyNonEmptyArray>["traverse"] = _traverse;

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray uniq
 */
export function uniq<A>(self: ReadonlyNonEmptyArray<A>, /** @@ auto */ E: P.Eq<A>): ReadonlyNonEmptyArray<A> {
  if (self.length === 1) {
    return self;
  }
  const out = [self[0]];
  const len = self.length;
  for (let i = 1; i < len; i++) {
    const a = self[i]!;
    if (!out.unsafeAsNonEmptyArray.elem(a, E)) {
      out.push(a);
    }
  }
  return out.unsafeAsNonEmptyArray;
}

/**
 * @@ fluent fncts.ReadonlyNonEmptyArray zipWith
 */
export function zipWith<A, B, C>(
  self: ReadonlyNonEmptyArray<A>,
  fb: ReadonlyNonEmptyArray<B>,
  f: (a: A, b: B) => C,
): ReadonlyNonEmptyArray<C> {
  const len = Math.min(self.length, fb.length);
  const cs  = allocWithHead(f(self[0], fb[0]), len);
  for (let i = 1; i < len; i++) {
    cs[i] = f(self[i]!, fb[i]!);
  }
  return cs;
}
