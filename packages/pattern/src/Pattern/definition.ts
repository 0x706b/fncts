import type { Guard } from "@fncts/base/data/Guard";

export const PatternNodeSymbol = Symbol("@fncts/pattern/PatternNode");
export type PatternNodeSymbol = typeof PatternNodeSymbol;

export const PatternNodeVariance = Symbol("@fncts/pattern/PatternNode");
export type PatternNodeVariance = typeof PatternNodeVariance;

export type PrimitiveLiteral = string | number | boolean | bigint | symbol | null | undefined;

export type PrimitiveKind = "string" | "number" | "boolean" | "bigint" | "symbol" | "nullish" | "nonNullable";

/**
 * @@ type fncts.pattern.WildcardPattern
 */
export interface WildcardPattern {
  readonly [PatternNodeSymbol]: "Wildcard";
}

/**
 * @@ type fncts.pattern.PrimitivePattern
 */
export interface PrimitivePattern<K extends PrimitiveKind = PrimitiveKind> {
  readonly [PatternNodeSymbol]: "Primitive";
  readonly kind: K;
}

/**
 * @@ type fncts.pattern.ArrayPattern
 */
export interface ArrayPattern<P = unknown> {
  readonly [PatternNodeSymbol]: "Array";
  readonly item: P;
}

/**
 * @@ type fncts.pattern.OptionalPattern
 */
export interface OptionalPattern<P = unknown> {
  readonly [PatternNodeSymbol]: "Optional";
  readonly pattern: P;
}

/**
 * @@ type fncts.pattern.UnionPattern
 */
export interface UnionPattern<Ps extends readonly [unknown, ...unknown[]] = readonly [unknown, ...unknown[]]> {
  readonly [PatternNodeSymbol]: "Union";
  readonly patterns: Ps;
}

/**
 * @@ type fncts.pattern.IntersectionPattern
 */
export interface IntersectionPattern<Ps extends readonly [unknown, ...unknown[]] = readonly [unknown, ...unknown[]]> {
  readonly [PatternNodeSymbol]: "Intersection";
  readonly patterns: Ps;
}

/**
 * @@ type fncts.pattern.NotPattern
 */
export interface NotPattern<P = unknown> {
  readonly [PatternNodeSymbol]: "Not";
  readonly pattern: P;
}

export declare const WhenInputSymbol: unique symbol;
export declare const WhenOutputSymbol: unique symbol;
export declare const WhenIsRefinementSymbol: unique symbol;

/**
 * @@ type fncts.pattern.WhenPattern
 */
export interface WhenPattern<I = unknown, O extends I = I, IsRefinement extends boolean = boolean> {
  readonly [PatternNodeSymbol]: "When";
  readonly [PatternNodeVariance]?: {
    I: (_: I) => boolean;
    O: (_: never) => O;
    IsRefinement: (_: never) => IsRefinement;
  };
  readonly predicate: (value: I) => boolean;
}

/**
 * @@ type fncts.pattern.TypePattern
 */
export interface TypePattern<A = unknown> {
  readonly [PatternNodeSymbol]: "Type";
  readonly guard: Guard<A>;
}

/**
 * @@ type fncts.pattern.SelectNamedPattern
 */
export interface SelectNamedPattern<Name extends string = string, P = unknown> {
  readonly [PatternNodeSymbol]: "SelectNamed";
  readonly name: Name;
  readonly pattern: P;
}

/**
 * @@ type fncts.pattern.SelectAnonymousPattern
 */
export interface SelectAnonymousPattern<P = unknown> {
  readonly [PatternNodeSymbol]: "SelectAnonymous";
  readonly pattern: P;
}

export type PatternNode =
  | WildcardPattern
  | PrimitivePattern<any>
  | ArrayPattern<any>
  | OptionalPattern<any>
  | UnionPattern<any>
  | IntersectionPattern<any>
  | NotPattern<any>
  | WhenPattern<any, any, any>
  | TypePattern<any>
  | SelectNamedPattern<any, any>
  | SelectAnonymousPattern<any>;
