import type { At, Cast, Extends, Key } from "./Any.js";
import type { False, True } from "./Boolean.js";
import type { Iteration, IterationOf, Next, Pos } from "./Iteration.js";
import type { Append, Head, Length, List, Pop, PrependAll, Tail } from "./List.js";

export type Path<O, P extends List<Key>> = _Path<O & {}, P> extends infer X ? Cast<X, any> : never;

export type _Path<O, P extends List<Key>, I extends Iteration = IterationOf<0>> = {
  [False]: _Path<At<O, P[Pos<I>]>, P, Next<I>>;
  [True]: O;
}[Extends<Pos<I>, Length<P>>];

export type AutoPath<A, P extends List<Index>> = HintPath<A, P, ExecPath<A, P>>;

type Index = number | string;

type KeyToIndex<K extends Key, SP extends List<Index>> = number extends K ? Head<SP> : K & Index;

declare const __Cont: unique symbol;
type __Cont = typeof __Cont;
declare const __Path: unique symbol;
type __Path = typeof __Path;

type _MetaPath<O, SP extends List<Index> = [], P extends List<Index> = []> = {
  [K in keyof O]: {
    [__Cont]: _MetaPath<O[K], Tail<SP>, Append<P, KeyToIndex<K, SP>>>;
    [__Path]: Append<P, KeyToIndex<K, SP>>;
  };
};

type MetaPath<O, SP extends List<Index> = [], P extends List<Index> = []> = {
  [__Cont]: _MetaPath<O, SP, P>;
  [__Path]: [];
};

type NextPath<OP> = At<UnionOf<At<OP, __Cont>>, __Path> extends infer X ? (undefined extends X ? never : X) : never;

type ExecPath<A, SP extends List<Index>> = NextPath<Path<MetaPath<A, SP>, PrependAll<SP, __Cont>>>;

type HintPath<A, SP extends List<Index>, Exec extends List<Index>> = [Exec] extends [never]
  ? ExecPath<A, Pop<SP>>
  : Exec | SP;

export type UnionOf<O> = O extends unknown ? _UnionOf<O> : never;

export type _UnionOf<O> = O[keyof O];

export type RequiredKeys<O> = O extends unknown ? _RequiredKeys<O> : never;

export type _RequiredKeys<O> = {
  [K in keyof O]-?: {} extends Pick<O, K> ? never : K;
}[keyof O];

export type OptionalKeys<O> = O extends unknown ? _OptionalKeys<O> : never;

export type _OptionalKeys<O> = {
  [K in keyof O]-?: {} extends Pick<O, K> ? K : never;
}[keyof O];

export type Pick<O, K extends Key> = O extends unknown ? _Pick<O, K> : never;

type __Pick<O, K extends keyof O> = {
  [P in K]: O[P];
} & {};

export type _Pick<O, K extends Key> = __Pick<O, keyof O & K>;

export type _Omit<O, K extends Key> = _Pick<O, Exclude<keyof O, K>>;

export type EnforceNonEmpty<O> = keyof O extends never ? never : O;
