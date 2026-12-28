import type { False, True } from "./Boolean.js";
import type { List } from "./List.js";

export type Cast<A, B> = A extends B ? A : B;

export type Extends<A, B> = [A] extends [never] ? False : A extends B ? True : False;

export type Contains<A, B> = Extends<A, B> extends True ? True : False;

export type Equals<A, B> =
  (<X>() => X extends B ? True : False) extends <X>() => X extends A ? True : False ? True : False;

export type Key = string | number | symbol;

export type Literal = string | number | bigint | boolean;

export type At<A, K extends Key> = A extends List
  ? number extends A["length"]
    ? K extends number | `${number}`
      ? A[never] | undefined
      : undefined
    : K extends keyof A
      ? A[K]
      : undefined
  : unknown extends A
    ? unknown
    : K extends keyof A
      ? A[K]
      : undefined;
