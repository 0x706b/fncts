import type * as P from "@fncts/base/typeclass";

/**
 * @@ fluent fncts.Iterable traverseToConcWithIndex
 */
export function _traverseToConcWithIndex<A, G extends Kind<Out<_>>, B>(
  ta: Iterable<A>,
  f: (i: number, a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<Conc<B>> {
  let output     = G.pure(Conc.empty<B>());
  const iterator = ta[Symbol.iterator]();
  let result: IteratorResult<A>;
  let i          = 0;
  while (!(result = iterator.next()).done) {
    output = G.zipWith(output, f(i, result.value), (bs, b) => bs.append(b));
    i++;
  }

  return output;
}

/**
 * @@ fluent fncts.Iterable traverseToConc
 */
export function _traverseToConc<A, G extends Kind<Out<_>>, B>(
  ta: Iterable<A>,
  f: (a: A) => G<B>,
  /** @@ auto */ G: P.Applicative<G>,
): G<Conc<B>> {
  return ta.traverseToConcWithIndex((_, a) => f(a), G);
}
