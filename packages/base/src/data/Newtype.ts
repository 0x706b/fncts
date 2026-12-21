/**
 * @@ type fncts.Newtype
 */
export interface Newtype<URI, A> {
  readonly _URI: URI;
  readonly _A: A;
}

export type CarrierOf<N> = N extends Newtype<any, infer A> ? A : never;

export declare namespace Newtype {
  export type Iso<N extends Newtype<any, any>> = NewtypeIso<N>;
  export type Iso1<F extends Kind<_>> = NewtypeIso1<F>;
  export type Iso2<F extends Kind<_, _>> = NewtypeIso2<F>;
  export type Iso4<F extends Kind<_, _, _, _>> = NewtypeIso4<F>;
}

/**
 * @@ type fncts.NewtypeOps
 */
export interface NewtypeOps {}

export const Newtype: NewtypeOps = {};

export interface NewtypeIso<N extends Newtype<any, any>> {
  /**
   * @@ macro identity
   */
  get: (_: CarrierOf<N>) => N;
  /**
   * @@ macro identity
   */
  reverseGet: (_: N) => CarrierOf<N>;
}

export interface NewtypeIso1<F extends Kind<_>> {
  /**
   * @@ macro identity
   */
  get: <A>(_: CarrierOf<F<A>>) => F<A>;
  /**
   * @@ macro identity
   */
  reverseGet: <A>(_: F<A>) => CarrierOf<F<A>>;
}

export interface NewtypeIso2<F extends Kind<_, _>> {
  /**
   * @@ macro identity
   */
  get: <E, A>(_: CarrierOf<F<E, A>>) => F<E, A>;
  /**
   * @@ macro identity
   */
  reverseGet: <E, A>(_: F<E, A>) => CarrierOf<F<E, A>>;
}

export interface NewtypeIso4<F extends Kind<_, _, _, _>> {
  /**
   * @@ macro identity
   */
  get: <I, R, E, A>(_: CarrierOf<F<I, R, E, A>>) => F<I, R, E, A>;
  /**
   * @@ macro identity
   */
  reverseGet: <I, R, E, A>(_: F<I, R, E, A>) => CarrierOf<F<I, R, E, A>>;
}

/**
 * @@ static fncts.NewtypeOps __call
 */
export const newtype = <N extends Newtype<any, any> = Newtype<any, any>>(): NewtypeIso<N> => ({
  get: unsafeCoerce,
  reverseGet: unsafeCoerce,
});

/**
 * @@ static fncts.NewtypeOps iso1
 */
export const iso1 = <F extends Kind<_>>(): NewtypeIso1<F> => ({
  get: unsafeCoerce,
  reverseGet: unsafeCoerce,
});

/**
 * @@ static fncts.NewtypeOps iso2
 */
export const iso2 = <F extends Kind<_, _>>(): NewtypeIso2<F> => ({
  get: unsafeCoerce,
  reverseGet: unsafeCoerce,
});

/**
 * @@ static fncts.NewtypeOps iso4
 */
export const iso4 = <F extends Kind<_, _, _, _>>(): NewtypeIso4<F> => ({
  get: unsafeCoerce,
  reverseGet: unsafeCoerce,
});
