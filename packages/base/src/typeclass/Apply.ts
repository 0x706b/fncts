import type { Functor } from "@fncts/base/typeclass/Functor";
import type { Semimonoidal } from "@fncts/base/typeclass/Semimonoidal";
import type { Object } from "@fncts/typelevel";

import { tuple } from "@fncts/base/data/function";

/**
 * @@ type fncts.Apply
 * @@ derive nominal
 */
export interface Apply<F extends Kind<Out<_>>> extends Semimonoidal<F>, Functor<F> {
  readonly zipWith: <A, B, C>(fa: F<A>, fb: F<B>, f: (a: A, b: B) => C) => F<C>;
}

/**
 * @@ type fncts.ApplyOps
 */
export interface ApplyOps {}

export const Apply: ApplyOps = {};

/**
 * @@ static fncts.ApplyOps zipWith
 * @@ fluent global zipWith
 */
export function zipWith<F extends Kind<Out<_>>, A, B, C>(
  self: F<A>,
  that: F<B>,
  f: (a: A, b: B) => C,
  /** @@ auto */ F: Apply<F>,
): F<C> {
  return F.zipWith(self, that, f);
}

/**
 * @@ static fncts.ApplyOps ap
 * @@ fluent global ap
 */
export function ap<F extends Kind<Out<_>>, A, B>(fab: F<(a: A) => B>, fa: F<A>, /** @@ auto */ F: Apply<F>): F<B> {
  return fab.zipWith(fa, (f, a) => f(a));
}

/**
 * @@ static fncts.ApplyOps zipLeft
 * @@ fluent global zipLeft
 */
export function zipLeft<F extends Kind<Out<_>>, A, B>(fa: F<A>, fb: F<B>, /** @@ auto */ F: Apply<F>): F<A> {
  return fa.zipWith(fb, (a, _) => a);
}

/**
 * @@ static fncts.ApplyOps zipRight
 * @@ fluent global zipRight
 */
export function zipRight<F extends Kind<Out<_>>, A, B>(fa: F<A>, fb: F<B>, /** @@ auto */ F: Apply<F>): F<B> {
  return fa.zipWith(fb, (_, b) => b);
}

export function apS<F extends Kind<Out<_>>, A, BN extends string, B>(
  fa: F<A>,
  name: Exclude<BN, keyof A>,
  fb: F<B>,
  /** @@ auto */ F: Apply<F>,
): F<{
  [K in keyof A | BN]: K extends keyof A ? A[K] : B;
}> {
  return fa.zipWith(fb, (a, b) => unsafeCoerce({ ...a, [name]: b }));
}

/**
 * @@ static fncts.ApplyOps sequenceS
 */
export function sequenceS<F extends Kind<Out<_>>, KS extends Readonly<Record<string, F<any>>>>(
  r: Object.EnforceNonEmpty<KS>,
  /** @@ auto */ F: Apply<F>,
): F<{
  [K in keyof KS]: KS[K] extends F<infer A> ? A : never;
}> {
  const keys = globalThis.Object.keys(r);
  const len  = keys.length;
  const f    = getRecordConstructor(keys);
  const values: Record<string, F<any>> = r;
  let fr = values[keys[0]!]!.map<F, any, any>(f);
  for (let i = 1; i < len; i++) {
    fr = fr.ap(values[keys[i]!]!);
  }
  return unsafeCoerce(fr);
}

export function sequenceT<F extends Kind<Out<_>>, KT extends readonly [F<any>, ...ReadonlyArray<F<any>>]>(
  t: [...KT],
  /** @@ auto */ F: Apply<F>,
): F<{
  [K in keyof KT]: KT[K] extends F<infer A> ? A : never;
}> {
  const len = t.length;
  const f   = getTupleConstructor(len);
  let fas   = t[0].map(f, F);
  for (let i = 1; i < len; i++) {
    fas = fas.ap(t[i]!);
  }
  return unsafeCoerce(fas);
}

/*
 * -------------------------------------------------------------------------------------------------
 * internal
 * -------------------------------------------------------------------------------------------------
 */

function curried(f: Function, n: number, acc: ReadonlyArray<unknown>) {
  return function (x: unknown) {
    const combined = Array(acc.length + 1);
    for (let i = 0; i < acc.length; i++) {
      combined[i] = acc[i];
    }
    combined[acc.length] = x;
    /* eslint-disable-next-line prefer-spread */
    return n === 0 ? f.apply(null, combined) : curried(f, n - 1, combined);
  };
}

const tupleConstructors: Record<number, (a: unknown) => any> = {
  1: (a) => [a],
  2: (a) => (b: any) => [a, b],
  3: (a) => (b: any) => (c: any) => [a, b, c],
  4: (a) => (b: any) => (c: any) => (d: any) => [a, b, c, d],
  5: (a) => (b: any) => (c: any) => (d: any) => (e: any) => [a, b, c, d, e],
};

function getTupleConstructor(len: number): (a: unknown) => any {
  if (!tupleConstructors.hasOwnProperty(len)) {
    tupleConstructors[len] = curried(tuple, len - 1, []);
  }
  return tupleConstructors[len]!;
}

function getRecordConstructor(keys: ReadonlyArray<string>) {
  const len = keys.length;
  return curried(
    (...args: ReadonlyArray<unknown>) => {
      const r: Record<string, unknown> = {};
      for (let i = 0; i < len; i++) {
        r[keys[i]!] = args[i];
      }
      return r;
    },
    len - 1,
    [],
  );
}
