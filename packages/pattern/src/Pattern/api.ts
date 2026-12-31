import type { Guard } from "@fncts/base/data/Guard";
import type {
  ArrayPattern,
  IntersectionPattern,
  NotPattern,
  OptionalPattern,
  PrimitiveKind,
  PrimitivePattern,
  SelectAnonymousPattern,
  SelectNamedPattern,
  TypePattern,
  UnionPattern,
  WhenPattern,
  WildcardPattern,
} from "@fncts/pattern/Pattern/definition";
import type { Check } from "@fncts/typelevel";

import { InvalidPatternError } from "@fncts/pattern/errors";
import { PatternNodeSymbol } from "@fncts/pattern/Pattern/definition";

export const _: WildcardPattern = {
  [PatternNodeSymbol]: "Wildcard",
};

function makePrimitive<K extends PrimitiveKind>(kind: K): PrimitivePattern<K> {
  return {
    [PatternNodeSymbol]: "Primitive",
    kind,
  };
}

export const string: PrimitivePattern<"string">           = makePrimitive("string");
export const number: PrimitivePattern<"number">           = makePrimitive("number");
export const boolean: PrimitivePattern<"boolean">         = makePrimitive("boolean");
export const bigint: PrimitivePattern<"bigint">           = makePrimitive("bigint");
export const symbol: PrimitivePattern<"symbol">           = makePrimitive("symbol");
export const nullish: PrimitivePattern<"nullish">         = makePrimitive("nullish");
export const nonNullable: PrimitivePattern<"nonNullable"> = makePrimitive("nonNullable");

export function array<const P>(item: P): ArrayPattern<P> {
  return {
    [PatternNodeSymbol]: "Array",
    item,
  };
}

export function optional<const P>(pattern: P): OptionalPattern<P> {
  return {
    [PatternNodeSymbol]: "Optional",
    pattern,
  };
}

export function union<const Ps extends readonly [unknown, ...unknown[]]>(...patterns: Ps): UnionPattern<Ps> {
  return {
    [PatternNodeSymbol]: "Union",
    patterns,
  };
}

export function intersection<const Ps extends readonly [unknown, ...unknown[]]>(
  ...patterns: Ps
): IntersectionPattern<Ps> {
  return {
    [PatternNodeSymbol]: "Intersection",
    patterns,
  };
}

export function not<const P>(pattern: P): NotPattern<P> {
  return {
    [PatternNodeSymbol]: "Not",
    pattern,
  };
}

export function when<I, O extends I>(predicate: (value: I) => value is O): WhenPattern<I, O, true>;
export function when<I>(predicate: (value: I) => boolean): WhenPattern<I, I, false>;
export function when<I>(predicate: (value: I) => boolean): WhenPattern<I, any, any> {
  return {
    [PatternNodeSymbol]: "When",
    predicate,
  };
}

export function type<A>(/** @@ auto */ guard: Guard<A>): TypePattern<A> {
  return {
    [PatternNodeSymbol]: "Type",
    guard,
  };
}

type SingleLiteralString<Name extends string> = string extends Name
  ? never
  : [Name] extends [never]
    ? never
    : Check<Check.IsUnion<Name>> extends Check.True
      ? never
      : Name;

export function select(): SelectAnonymousPattern<WildcardPattern>;
export function select<const Name extends string>(
  name: SingleLiteralString<Name>,
): SelectNamedPattern<Name, WildcardPattern>;
export function select<const Name extends string, const P>(
  name: SingleLiteralString<Name>,
  pattern: P,
): SelectNamedPattern<Name, P>;
export function select<const P>(pattern: [P] extends [string] ? never : P): SelectAnonymousPattern<P>;
export function select(first?: unknown, second?: unknown): unknown {
  if (arguments.length === 0) {
    return {
      [PatternNodeSymbol]: "SelectAnonymous",
      pattern: _,
    };
  }
  if (arguments.length === 1) {
    if (typeof first === "string") {
      return {
        [PatternNodeSymbol]: "SelectNamed",
        name: first,
        pattern: _,
      };
    }
    return {
      [PatternNodeSymbol]: "SelectAnonymous",
      pattern: first,
    };
  }
  if (typeof first !== "string") {
    throw new InvalidPatternError("InvalidCapture");
  }
  return {
    [PatternNodeSymbol]: "SelectNamed",
    name: first,
    pattern: second,
  };
}

export const P = {
  _,
  string,
  number,
  boolean,
  bigint,
  symbol,
  nullish,
  nonNullable,
  array,
  optional,
  union,
  intersection,
  not,
  when,
  type,
  select,
} as const;

export const Pattern = P;
