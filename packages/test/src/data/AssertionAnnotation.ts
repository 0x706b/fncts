import type { AssertionIO } from "../control/AssertionIO/definition.js";
import type { AssertionFormatterContext } from "../control/TestRenderer/internal.js";
import type { AssertionValue } from "./AssertionValue/definition.js";
import type { Diff } from "@fncts/base/data/Diff";
import type { ShowComputation } from "@fncts/base/data/Showable";

import { formatValue, ShowDoc } from "@fncts/base/data/Showable";

import { formatEqualityAssertion } from "../control/TestRenderer/diff.js";
import {
  formatHeaderWithChild,
  formatSatisfiedPhrase,
  nonEmptyTail,
  unwrapChainOrWrap,
} from "../control/TestRenderer/internal.js";

/** This symbol holds the variance metadata for {@link AssertionAnnotation}. */
export const AssertionAnnotationVariance = Symbol.for("fncts.test.data.AssertionAnnotation.Variance");
/** This is the type of {@link AssertionAnnotationVariance}. */
export type AssertionAnnotationVariance = typeof AssertionAnnotationVariance;

/** This symbol identifies {@link AssertionAnnotation} instances at runtime. */
export const AssertionAnnotationTypeId = Symbol.for("fncts.test.data.AssertionAnnotation");
/** This is the type of {@link AssertionAnnotationTypeId}. */
export type AssertionAnnotationTypeId = typeof AssertionAnnotationTypeId;

/**
 * This function formats an assertion when a matching annotation is present.
 * If it returns `Nothing()`, the renderer tries earlier annotations and then the fallback formatters.
 */
export type AssertionAnnotationFormatter<V> = (
  value: V,
  av: AssertionValue<any>,
  ctx: AssertionFormatterContext,
) => Maybe<ShowComputation>;

/**
 * This typed key attaches data and an optional formatter to an assertion.
 *
 * @@ type fncts.test.data.AssertionAnnotation
 * @@ companion fncts.test.data.AssertionAnnotationOps
 */
export class AssertionAnnotation<V> implements Hashable, Equatable {
  get [AssertionAnnotationTypeId](): AssertionAnnotationTypeId {
    return AssertionAnnotationTypeId;
  }
  declare [AssertionAnnotationVariance]: {
    readonly _V: (_: never) => V;
  };
  constructor(
    readonly tag: Tag<V>,
    readonly identifier: string,
    readonly combine: (v1: V, v2: V) => V,
    readonly format?: AssertionAnnotationFormatter<V>,
  ) {}
  get [Symbol.hash]() {
    return Hashable.combine(Hashable.string(this.identifier), Hashable.unknown(this.tag));
  }
  [Symbol.equals](that: unknown) {
    return (
      isAssertionAnnotation(that) && Equatable.strictEquals(this.tag, that.tag) && this.identifier === that.identifier
    );
  }
}

/** This guard returns `true` if `u` is an {@link AssertionAnnotation}. */
export function isAssertionAnnotation(u: unknown): u is AssertionAnnotation<unknown> {
  return hasInheritedTypeId(u, AssertionAnnotationTypeId);
}

/** This interface describes the value of the built-in {@link Equality} annotation. */
export interface EqualityAnnotation {
  readonly expected: unknown;
  readonly diff?: Diff<any>;
}

/** This tag identifies the built-in {@link Equality} annotation. */
export const EqualityTag = Tag<EqualityAnnotation>();

/**
 * This built-in annotation holds the expected value and an optional diff for an equality assertion.
 *
 * @@ static fncts.test.data.AssertionAnnotationOps Equality
 */
export const Equality = new AssertionAnnotation(
  EqualityTag,
  "Equality",
  (_, b) => b,
  (value, av, ctx) =>
    Just(formatEqualityAssertion(value.expected, av.value, ctx.isNegated, value.diff, ctx.diffOptions)),
);

/** This interface describes the value of the built-in {@link Negation} annotation. */
export interface NegationAnnotation {
  readonly inner: AssertionIO<any>;
}

/** This tag identifies the built-in {@link Negation} annotation. */
export const NegationTag = Tag<NegationAnnotation>();

/**
 * This built-in annotation marks a negated assertion and points to its inner assertion.
 *
 * @@ static fncts.test.data.AssertionAnnotationOps Negation
 */
export const Negation = new AssertionAnnotation(
  NegationTag,
  "Negation",
  (_, b) => b,
  (value, av, ctx) => Just(formatValue(unwrapChainOrWrap(value.inner, av, { ...ctx, isNegated: !ctx.isNegated }))),
);

/** This interface describes the value of the built-in {@link Label} annotation. */
export interface LabelAnnotation {
  readonly inner: AssertionIO<any>;
  readonly label: string;
}

/** This tag identifies the built-in {@link Label} annotation. */
export const LabelTag = Tag<LabelAnnotation>();

/**
 * This built-in annotation attaches a display label to an assertion.
 *
 * @@ static fncts.test.data.AssertionAnnotationOps Label
 */
export const Label = new AssertionAnnotation(
  LabelTag,
  "Label",
  (_, b) => b,
  (value, av, ctx) => {
    const labelLine  = ShowDoc.concat(ShowDoc.styled("Label: ", "dim"), ShowDoc.styled(value.label, "info"));
    const childInput = unwrapChainOrWrap(value.inner, av, ctx);
    return Just(formatValue(childInput).map((childDoc) => ShowDoc.lines([labelLine, childDoc])));
  },
);

/** This interface describes the value of the built-in {@link Combinator} annotation. */
export interface CombinatorAnnotation {
  readonly op: "&&" | "||";
  readonly left: AssertionIO<any>;
  readonly right: AssertionIO<any>;
}

/** This tag identifies the built-in {@link Combinator} annotation. */
export const CombinatorTag = Tag<CombinatorAnnotation>();

/**
 * This built-in annotation describes a boolean combinator (`&&` or `||`) and its two child assertions.
 *
 * @@ static fncts.test.data.AssertionAnnotationOps Combinator
 */
export const Combinator = new AssertionAnnotation(
  CombinatorTag,
  "Combinator",
  (_, b) => b,
  (_value, av, ctx) => {
    const tail = nonEmptyTail(ctx.chain);
    return Just(
      formatValue(av.value)
        .zipWith(formatValue(av.assertion.value.render), (actualDoc, renderDoc) =>
          ShowDoc.concat(actualDoc, formatSatisfiedPhrase(ctx.isNegated), renderDoc),
        )
        .flatMap((header) =>
          tail.match(
            () => Pure.succeedNow(header),
            (tailList) => formatHeaderWithChild(header, tailList.head, ctx, tailList),
          ),
        ),
    );
  },
);

/** This type describes the callback value of the built-in {@link Format} annotation. */
export type FormatAnnotation = (av: AssertionValue<any>, ctx: AssertionFormatterContext) => Maybe<ShowComputation>;

/** This tag identifies the built-in {@link Format} annotation. */
export const FormatTag = Tag<FormatAnnotation>();

/**
 * This built-in annotation attaches a custom formatter callback to a single assertion.
 *
 * @@ static fncts.test.data.AssertionAnnotationOps Format
 */
export const Format = new AssertionAnnotation(
  FormatTag,
  "Format",
  (_, b) => b,
  (value, av, ctx) => value(av, ctx),
);
