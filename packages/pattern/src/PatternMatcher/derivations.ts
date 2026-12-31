import type { IsValidCapturePattern } from "@fncts/pattern/internal/captures";
import type {
  ArrayPattern,
  IntersectionPattern,
  NotPattern,
  OptionalPattern,
  PatternNode,
  PrimitiveKind,
  PrimitiveLiteral,
  PrimitivePattern,
  SelectAnonymousPattern,
  SelectNamedPattern,
  TypePattern,
  UnionPattern,
  WhenPattern,
  WildcardPattern,
} from "@fncts/pattern/Pattern/definition";
import type {
  CaptureShape,
  MatchResult,
  PatternMatcher,
  PreparedPattern,
} from "@fncts/pattern/PatternMatcher/definition";
import type { Check } from "@fncts/typelevel";
import type { OptionalKeys } from "@fncts/typelevel/Object";

import { InvalidPatternError } from "@fncts/pattern/errors";
import {
  aggregateArraySelections,
  assertNoCaptures,
  createNullRecord,
  defineDataProp,
  definePropAny,
  makeSkippedSelections,
  mergeCaptureShapes,
  mergeSelectionRecords,
  NONE_CAPTURE_SHAPE,
  unifyUnionCaptureShapes,
  wrapArrayCaptureShape,
} from "@fncts/pattern/internal/captures";
import { PatternNodeSymbol, PatternNodeVariance } from "@fncts/pattern/Pattern/definition";
import { AnonymousCaptureKey } from "@fncts/pattern/PatternMatcher/definition";

const NO_MATCH: MatchResult   = { matched: false };
const MATCH_NONE: MatchResult = { matched: true, selections: undefined };

function sameValueZero(a: unknown, b: unknown): boolean {
  return a === b || (a !== a && b !== b);
}

function makeLiteralMatcher<P extends PrimitiveLiteral>(): PatternMatcher<P> {
  return {
    prepare: (pattern: P): PreparedPattern => ({
      captures: { mode: "none" },
      test: (value: unknown, present: boolean): MatchResult =>
        present && sameValueZero(value, pattern) ? MATCH_NONE : NO_MATCH,
    }),
  };
}

/**
 * @@ implicit
 */
export const stringMatcher: PatternMatcher<string> = makeLiteralMatcher<string>();

/**
 * @@ implicit
 */
export const numberMatcher: PatternMatcher<number> = makeLiteralMatcher<number>();

/**
 * @@ implicit
 */
export const booleanMatcher: PatternMatcher<boolean> = makeLiteralMatcher<boolean>();

/**
 * @@ implicit
 */
export const bigintMatcher: PatternMatcher<bigint> = makeLiteralMatcher<bigint>();

/**
 * @@ implicit
 */
export const symbolMatcher: PatternMatcher<symbol> = makeLiteralMatcher<symbol>();

/**
 * @@ implicit
 */
export const undefinedMatcher: PatternMatcher<undefined> = makeLiteralMatcher<undefined>();

/**
 * @@ implicit
 */
export const nullMatcher: PatternMatcher<null> = makeLiteralMatcher<null>();

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 10
 */
export function deriveLiteral<P extends PrimitiveLiteral>(
  ..._: [P] extends [PrimitiveLiteral] ? [] : never
): PatternMatcher<P> {
  return makeLiteralMatcher<P>();
}

function validateNode(pattern: unknown, tag: PatternNode[PatternNodeSymbol], fields: readonly PropertyKey[]): void {
  if (typeof pattern !== "object" || pattern === null) {
    throw new InvalidPatternError("UnsupportedShape");
  }
  const proto = Object.getPrototypeOf(pattern);
  if (proto !== Object.prototype && proto !== null) {
    throw new InvalidPatternError("UnsupportedShape");
  }
  for (const key of [PatternNodeSymbol, ...fields]) {
    if (!Object.prototype.hasOwnProperty.call(pattern, key)) {
      throw new InvalidPatternError("MissingField");
    }
  }
  for (const key of Reflect.ownKeys(pattern)) {
    if (key !== PatternNodeSymbol && !fields.includes(key) && !(tag === "When" && key === PatternNodeVariance)) {
      throw new InvalidPatternError("UnexpectedField");
    }
  }
  if ((pattern as PatternNode)[PatternNodeSymbol] !== tag) {
    throw new InvalidPatternError("UnsupportedShape");
  }
}

/**
 * @@ implicit
 */
export const wildcardMatcher: PatternMatcher<WildcardPattern> = {
  prepare: (pattern): PreparedPattern => {
    validateNode(pattern, "Wildcard", []);
    return {
      captures: { mode: "none" },
      test: (_value: unknown, present: boolean): MatchResult => (present ? MATCH_NONE : NO_MATCH),
    };
  },
};

function matchesPrimitive(kind: PrimitiveKind, value: unknown): boolean {
  switch (kind) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number";
    case "boolean":
      return typeof value === "boolean";
    case "bigint":
      return typeof value === "bigint";
    case "symbol":
      return typeof value === "symbol";
    case "nullish":
      return value === null || value === undefined;
    case "nonNullable":
      return value !== null && value !== undefined;
  }
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function derivePrimitive<P extends PrimitivePattern<any>>(
  ..._: [P] extends [PrimitivePattern<any>] ? [] : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P): PreparedPattern => {
      validateNode(pattern, "Primitive", ["kind"]);
      const kind = pattern.kind;
      if (!["string", "number", "boolean", "bigint", "symbol", "nullish", "nonNullable"].includes(kind)) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      return {
        captures: { mode: "none" },
        test: (value: unknown, present: boolean): MatchResult =>
          present && matchesPrimitive(kind, value) ? MATCH_NONE : NO_MATCH,
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveSelectNamed<P extends SelectNamedPattern<any, any>>(
  ...[innerMatcher]: [P] extends [SelectNamedPattern<any, infer Inner>]
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [inner: PatternMatcher<Inner>]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      validateNode(pattern, "SelectNamed", ["name", "pattern"]);
      if (typeof pattern.name !== "string") {
        throw new InvalidPatternError("InvalidCapture");
      }
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      if (!innerMatcher || typeof innerMatcher.prepare !== "function") {
        throw new InvalidPatternError("UnsupportedShape");
      }
      let preparedInner: PreparedPattern;
      active.add(pattern);
      try {
        preparedInner = innerMatcher.prepare(pattern.pattern, active);
      } finally {
        active.delete(pattern);
      }
      const selfFields = createNullRecord<{ readonly arrayDepth: number }>();
      defineDataProp(selfFields, pattern.name, { arrayDepth: 0 });
      const captures = mergeCaptureShapes({ mode: "named", fields: selfFields }, preparedInner.captures);
      const name     = pattern.name;
      return {
        captures,
        test: (value: unknown, present: boolean): MatchResult => {
          const res = preparedInner.test(value, present);
          if (!res.matched) {
            return NO_MATCH;
          }
          const selfRecord = Object.create(null) as Record<PropertyKey, unknown>;
          definePropAny(selfRecord, name, value);
          return {
            matched: true,
            selections: mergeSelectionRecords(selfRecord, res.selections),
          };
        },
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveSelectAnonymous<P extends SelectAnonymousPattern<any>>(
  ...[innerMatcher]: [P] extends [SelectAnonymousPattern<infer Inner>]
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [inner: PatternMatcher<Inner>]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      validateNode(pattern, "SelectAnonymous", ["pattern"]);
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      if (!innerMatcher || typeof innerMatcher.prepare !== "function") {
        throw new InvalidPatternError("UnsupportedShape");
      }
      let preparedInner: PreparedPattern;
      active.add(pattern);
      try {
        preparedInner = innerMatcher.prepare(pattern.pattern, active);
      } finally {
        active.delete(pattern);
      }
      const captures = mergeCaptureShapes({ mode: "anonymous", arrayDepth: 0 }, preparedInner.captures);
      return {
        captures,
        test: (value: unknown, present: boolean): MatchResult => {
          const res = preparedInner.test(value, present);
          if (!res.matched) {
            return NO_MATCH;
          }
          const out = Object.create(null) as Record<PropertyKey, unknown>;
          definePropAny(out, AnonymousCaptureKey, value);
          return { matched: true, selections: out };
        },
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveOptional<P extends OptionalPattern<any>>(
  ...[innerMatcher]: [P] extends [OptionalPattern<infer Inner>]
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [inner: PatternMatcher<Inner>]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      validateNode(pattern, "Optional", ["pattern"]);
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      if (!innerMatcher || typeof innerMatcher.prepare !== "function") {
        throw new InvalidPatternError("UnsupportedShape");
      }
      let preparedInner: PreparedPattern;
      active.add(pattern);
      try {
        preparedInner = innerMatcher.prepare(pattern.pattern, active);
      } finally {
        active.delete(pattern);
      }
      return {
        captures: preparedInner.captures,
        test: (value: unknown, present: boolean): MatchResult => {
          if (!present || value === undefined) {
            return {
              matched: true,
              selections: makeSkippedSelections(preparedInner.captures),
            };
          }
          return preparedInner.test(value, true);
        },
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveUnion<P extends UnionPattern<any>>(
  ...[memberMatchers]: [P] extends [UnionPattern<infer Ps>]
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [members: { [K in keyof Ps]: PatternMatcher<Ps[K]> }]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      validateNode(pattern, "Union", ["patterns"]);
      if (!Array.isArray(pattern.patterns)) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      if (pattern.patterns.length === 0) {
        throw new InvalidPatternError("EmptyLogical");
      }
      if (pattern.patterns.length !== memberMatchers.length) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      const preparedMembers: Array<PreparedPattern> = [];
      active.add(pattern);
      try {
        for (let i = 0; i < memberMatchers.length; i++) {
          const matcher = memberMatchers[i] as PatternMatcher<unknown>;
          if (!matcher || typeof matcher.prepare !== "function") {
            throw new InvalidPatternError("UnsupportedShape");
          }
          preparedMembers.push(matcher.prepare(pattern.patterns[i], active));
        }
      } finally {
        active.delete(pattern);
      }
      const captures = unifyUnionCaptureShapes(preparedMembers.map((m) => m.captures));
      return {
        captures,
        test: (value: unknown, present: boolean): MatchResult => {
          for (const member of preparedMembers) {
            const res = member.test(value, present);
            if (res.matched) {
              return res;
            }
          }
          return NO_MATCH;
        },
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveIntersection<P extends IntersectionPattern<any>>(
  ...[memberMatchers]: [P] extends [IntersectionPattern<infer Ps>]
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [members: { [K in keyof Ps]: PatternMatcher<Ps[K]> }]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      validateNode(pattern, "Intersection", ["patterns"]);
      if (!Array.isArray(pattern.patterns)) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      if (pattern.patterns.length === 0) {
        throw new InvalidPatternError("EmptyLogical");
      }
      if (pattern.patterns.length !== memberMatchers.length) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      const preparedMembers: Array<PreparedPattern> = [];
      active.add(pattern);
      try {
        for (let i = 0; i < memberMatchers.length; i++) {
          const matcher = memberMatchers[i] as PatternMatcher<unknown>;
          if (!matcher || typeof matcher.prepare !== "function") {
            throw new InvalidPatternError("UnsupportedShape");
          }
          preparedMembers.push(matcher.prepare(pattern.patterns[i], active));
        }
      } finally {
        active.delete(pattern);
      }
      let captures: CaptureShape = NONE_CAPTURE_SHAPE;
      for (const member of preparedMembers) {
        captures = mergeCaptureShapes(captures, member.captures);
      }
      return {
        captures,
        test: (value: unknown, present: boolean): MatchResult => {
          let selections: Record<PropertyKey, unknown> | undefined = undefined;
          for (const member of preparedMembers) {
            const res = member.test(value, present);
            if (!res.matched) {
              return NO_MATCH;
            }
            selections = mergeSelectionRecords(selections, res.selections);
          }
          return { matched: true, selections };
        },
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveNot<P extends NotPattern<any>>(
  ...[innerMatcher]: [P] extends [NotPattern<infer Inner>]
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [inner: PatternMatcher<Inner>]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      validateNode(pattern, "Not", ["pattern"]);
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      if (!innerMatcher || typeof innerMatcher.prepare !== "function") {
        throw new InvalidPatternError("UnsupportedShape");
      }
      let preparedInner: PreparedPattern;
      active.add(pattern);
      try {
        preparedInner = innerMatcher.prepare(pattern.pattern, active);
      } finally {
        active.delete(pattern);
      }
      assertNoCaptures(preparedInner.captures);
      return {
        captures: NONE_CAPTURE_SHAPE,
        test: (value: unknown, present: boolean): MatchResult => {
          if (!present) {
            return NO_MATCH;
          }
          return preparedInner.test(value, true).matched ? NO_MATCH : MATCH_NONE;
        },
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveWhen<P extends WhenPattern<any, any, any>>(
  ..._: [P] extends [WhenPattern<any, any, any>] ? [] : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P): PreparedPattern => {
      validateNode(pattern, "When", ["predicate"]);
      if (typeof pattern.predicate !== "function") {
        throw new InvalidPatternError("UnsupportedShape");
      }
      const predicate = pattern.predicate;
      return {
        captures: { mode: "none" },
        test: (value: unknown, present: boolean): MatchResult =>
          present && predicate(value) === true ? MATCH_NONE : NO_MATCH,
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveType<P extends TypePattern<any>>(
  ..._: [P] extends [TypePattern<any>] ? [] : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P): PreparedPattern => {
      validateNode(pattern, "Type", ["guard"]);
      const guard = pattern.guard;
      if (
        guard === null ||
        (typeof guard !== "object" && typeof guard !== "function") ||
        typeof guard.is !== "function"
      ) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      return {
        captures: { mode: "none" },
        test: (value: unknown, present: boolean): MatchResult => (present && guard.is(value) ? MATCH_NONE : NO_MATCH),
      };
    },
  };
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 5
 */
export function deriveArray<P extends ArrayPattern<any>>(
  ...[itemMatcher]: [P] extends [ArrayPattern<infer Item>]
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [item: PatternMatcher<Item>]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      validateNode(pattern, "Array", ["item"]);
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      if (!itemMatcher || typeof itemMatcher.prepare !== "function") {
        throw new InvalidPatternError("UnsupportedShape");
      }
      let preparedItem: PreparedPattern;
      active.add(pattern);
      try {
        preparedItem = itemMatcher.prepare(pattern.item, active);
      } finally {
        active.delete(pattern);
      }
      const captures = wrapArrayCaptureShape(preparedItem.captures);
      return {
        captures,
        test: (value: unknown, present: boolean): MatchResult => {
          if (!present || !Array.isArray(value)) {
            return NO_MATCH;
          }
          const len     = value.length;
          const collect = preparedItem.captures.mode !== "none";
          const elementResults: Array<Record<PropertyKey, unknown> | undefined> = collect ? new Array(len) : [];
          for (let i = 0; i < len; i++) {
            if (!Object.prototype.hasOwnProperty.call(value, i)) {
              return NO_MATCH;
            }
            const res = preparedItem.test(value[i], true);
            if (!res.matched) {
              return NO_MATCH;
            }
            if (collect) {
              elementResults[i] = res.selections;
            }
          }
          if (!collect) {
            return MATCH_NONE;
          }
          return {
            matched: true,
            selections: aggregateArraySelections(preparedItem.captures, elementResults),
          };
        },
      };
    },
  };
}

type IsAny<T> = 0 extends 1 & T ? true : false;

type IsFixedTuplePattern<P> =
  IsAny<P> extends true
    ? never
    : [P] extends [readonly unknown[]]
      ? Check.Not<Check.IsUnion<P>> & (number extends P["length"] ? never : unknown)
      : never;

function isOwnEnumerable(target: object, key: PropertyKey): boolean {
  return Object.prototype.propertyIsEnumerable.call(target, key);
}

function isTupleIndexKey(key: PropertyKey, length: number): boolean {
  if (typeof key !== "string") {
    return false;
  }
  const idx = Number(key);
  return Number.isInteger(idx) && idx >= 0 && idx < length && String(idx) === key;
}

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 15
 */
export function deriveTuple<P extends readonly unknown[]>(
  ...[elements]: Check<IsFixedTuplePattern<P>> extends Check.True
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [
          elements: {
            [K in keyof P]: PatternMatcher<P[K]>;
          },
        ]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      if (!Array.isArray(pattern)) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      const len = elements.length;
      if (pattern.length !== len) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      for (const key of Reflect.ownKeys(pattern)) {
        if (key === "length") {
          continue;
        }
        if (isOwnEnumerable(pattern, key) && !isTupleIndexKey(key, len)) {
          throw new InvalidPatternError("UnexpectedField");
        }
      }
      for (let i = 0; i < len; i++) {
        if (!Object.prototype.hasOwnProperty.call(pattern, i) || !isOwnEnumerable(pattern, i)) {
          throw new InvalidPatternError("MissingField");
        }
      }
      const preparedElements: Array<PreparedPattern> = [];
      let captures: CaptureShape                     = NONE_CAPTURE_SHAPE;
      active.add(pattern);
      try {
        for (let i = 0; i < len; i++) {
          const matcher = elements[i] as PatternMatcher<unknown>;
          if (!matcher || typeof matcher.prepare !== "function") {
            throw new InvalidPatternError("UnsupportedShape");
          }
          const prep = matcher.prepare(pattern[i], active);
          captures   = mergeCaptureShapes(captures, prep.captures);
          preparedElements.push(prep);
        }
      } finally {
        active.delete(pattern);
      }
      return {
        captures,
        test: (value: unknown, present: boolean): MatchResult => {
          if (!present || !Array.isArray(value) || value.length !== len) {
            return NO_MATCH;
          }
          let selections: Record<PropertyKey, unknown> | undefined = undefined;
          for (let i = 0; i < len; i++) {
            if (!Object.prototype.hasOwnProperty.call(value, i)) {
              return NO_MATCH;
            }
            const res = preparedElements[i]!.test(value[i], true);
            if (!res.matched) {
              return NO_MATCH;
            }
            selections = mergeSelectionRecords(selections, res.selections);
          }
          return { matched: true, selections };
        },
      };
    },
  };
}

type HasIndexSignature<P> = [string] extends [keyof P]
  ? true
  : [number] extends [keyof P]
    ? true
    : [symbol] extends [keyof P]
      ? true
      : string extends keyof P
        ? true
        : number extends keyof P
          ? true
          : symbol extends keyof P
            ? true
            : false;

type HasCallOrConstructSignature<P> = P extends (...args: any[]) => any
  ? true
  : P extends abstract new (...args: any[]) => any
    ? true
    : false;

type IsPatternObject<P> =
  IsAny<P> extends true
    ? never
    : [P] extends [object]
      ? [P] extends [PatternNode]
        ? never
        : [P] extends [readonly unknown[]]
          ? never
          : HasCallOrConstructSignature<P> extends true
            ? never
            : HasIndexSignature<P> extends true
              ? never
              : Check.Not<Check.IsUnion<P>> & ([OptionalKeys<P>] extends [never] ? unknown : never)
      : never;

/**
 * @@ derive fncts.pattern.PatternMatcher<_> 20
 */
export function deriveObject<P extends object>(
  ...[fields]: Check<IsPatternObject<P>> extends Check.True
    ? Check<IsValidCapturePattern<P>> extends Check.True
      ? [
          fields: {
            [K in keyof P]: PatternMatcher<P[K]>;
          },
        ]
      : never
    : never
): PatternMatcher<P> {
  return {
    prepare: (pattern: P, active: WeakSet<object>): PreparedPattern => {
      if (typeof pattern !== "object" || pattern === null || Array.isArray(pattern)) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      const proto = Object.getPrototypeOf(pattern);
      if (proto !== Object.prototype && proto !== null) {
        throw new InvalidPatternError("UnsupportedShape");
      }
      if (active.has(pattern)) {
        throw new InvalidPatternError("CyclicPattern");
      }
      const fieldKeys   = Reflect.ownKeys(fields).filter((key) => isOwnEnumerable(fields, key));
      const patternKeys = Reflect.ownKeys(pattern).filter((key) => isOwnEnumerable(pattern, key));
      for (const key of fieldKeys) {
        if (!isOwnEnumerable(pattern, key)) {
          throw new InvalidPatternError("MissingField");
        }
      }
      if (patternKeys.length !== fieldKeys.length) {
        throw new InvalidPatternError("UnexpectedField");
      }
      const entries: Array<readonly [PropertyKey, PreparedPattern]> = [];
      let captures: CaptureShape = NONE_CAPTURE_SHAPE;
      active.add(pattern);
      try {
        for (const key of patternKeys) {
          const matcher = (fields as Record<PropertyKey, PatternMatcher<unknown>>)[key];
          if (!matcher || typeof matcher.prepare !== "function") {
            throw new InvalidPatternError("UnsupportedShape");
          }
          const subPattern = (pattern as Record<PropertyKey, unknown>)[key];
          const prep       = matcher.prepare(subPattern, active);
          captures         = mergeCaptureShapes(captures, prep.captures);
          entries.push([key, prep]);
        }
      } finally {
        active.delete(pattern);
      }
      return {
        captures,
        test: (value: unknown, present: boolean): MatchResult => {
          if (!present) {
            return NO_MATCH;
          }
          if (value === null || (typeof value !== "object" && typeof value !== "function")) {
            return NO_MATCH;
          }
          const candidate = value as Record<PropertyKey, unknown>;
          let selections: Record<PropertyKey, unknown> | undefined = undefined;
          for (const [key, prepared] of entries) {
            const hasKey = key in candidate;
            const res    = hasKey ? prepared.test(candidate[key], true) : prepared.test(undefined, false);
            if (!res.matched) {
              return NO_MATCH;
            }
            selections = mergeSelectionRecords(selections, res.selections);
          }
          return { matched: true, selections };
        },
      };
    },
  };
}
