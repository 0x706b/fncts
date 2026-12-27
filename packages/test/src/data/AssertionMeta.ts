import type { AssertionIO } from "../control/AssertionIO/definition.js";
import type { Diff } from "@fncts/base/data/Diff";

export const enum AssertionMetaTag {
  Equality = "Equality",
  Negation = "Negation",
  Label = "Label",
  Combinator = "Combinator",
}

export interface EqualityMeta {
  readonly _tag: AssertionMetaTag.Equality;
  readonly expected: unknown;
  readonly diff?: Diff<any>;
}

export interface NegationMeta {
  readonly _tag: AssertionMetaTag.Negation;
  readonly inner: AssertionIO<any>;
}

export interface LabelMeta {
  readonly _tag: AssertionMetaTag.Label;
  readonly inner: AssertionIO<any>;
  readonly label: string;
}

export interface CombinatorMeta {
  readonly _tag: AssertionMetaTag.Combinator;
  readonly op: "&&" | "||";
  readonly left: AssertionIO<any>;
  readonly right: AssertionIO<any>;
}

/**
 * @@ type fncts.test.data.AssertionMeta
 * @@ companion fncts.test.data.AssertionMetaOps
 */
export type AssertionMeta = EqualityMeta | NegationMeta | LabelMeta | CombinatorMeta;

/** @@ type fncts.test.data.AssertionMetaOps */
export interface AssertionMetaOps {}
export const AssertionMeta: AssertionMetaOps = {};

/** @@ static fncts.test.data.AssertionMetaOps equality */
export function equality(expected: unknown, diff?: Diff<any>): EqualityMeta {
  return { _tag: AssertionMetaTag.Equality, expected, diff };
}

/** @@ static fncts.test.data.AssertionMetaOps negation */
export function negation(inner: AssertionIO<any>): NegationMeta {
  return { _tag: AssertionMetaTag.Negation, inner };
}

/** @@ static fncts.test.data.AssertionMetaOps label */
export function label(inner: AssertionIO<any>, label: string): LabelMeta {
  return { _tag: AssertionMetaTag.Label, inner, label };
}

/** @@ static fncts.test.data.AssertionMetaOps combinator */
export function combinator(op: CombinatorMeta["op"], left: AssertionIO<any>, right: AssertionIO<any>): CombinatorMeta {
  return { _tag: AssertionMetaTag.Combinator, op, left, right };
}

/** @@ pipeable fncts.test.data.AssertionMeta match */
export function match<A, B, C, D>(cases: {
  Equality: (meta: EqualityMeta) => A;
  Negation: (meta: NegationMeta) => B;
  Label: (meta: LabelMeta) => C;
  Combinator: (meta: CombinatorMeta) => D;
}): (self: AssertionMeta) => A | B | C | D {
  return (self) => {
    switch (self._tag) {
      case AssertionMetaTag.Equality:
        return cases.Equality(self);
      case AssertionMetaTag.Negation:
        return cases.Negation(self);
      case AssertionMetaTag.Label:
        return cases.Label(self);
      case AssertionMetaTag.Combinator:
        return cases.Combinator(self);
    }
  };
}
