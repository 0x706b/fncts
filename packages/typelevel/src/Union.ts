import type { Cast, Extends } from "./Any.js";
import type { False } from "./Boolean.js";
import type { List, Prepend } from "./List.js";

export type IntersectionOf<U> = (U extends unknown ? (k: U) => void : never) extends (k: infer I) => void ? I : never;

export type Last<U> =
  IntersectionOf<U extends unknown ? (x: U) => void : never> extends (x: infer P) => void ? P : never;

export type ListOf<U> = _ListOf<U> extends infer X ? Cast<X, List> : never;

type _ListOf<U, LN extends List = [], LastU = Last<U>> =
  Extends<[U], [never]> extends False ? _ListOf<Exclude<U, LastU>, Prepend<LN, LastU>> : LN;

