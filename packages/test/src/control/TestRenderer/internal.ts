import type { Render } from "../../data/Render.js";
import type { RenderParam } from "../../data/RenderParam.js";
import type { AssertionIO } from "../AssertionIO/definition.js";
import type { EqualityDiffOptions } from "./diff.js";
import type { ShowComputation } from "@fncts/base/data/Showable";

import { formatValue, ShowDoc } from "@fncts/base/data/Showable";
import { isObject } from "@fncts/base/util/predicates";

import { AssertionValue } from "../../data/AssertionValue/definition.js";
import { RenderTag } from "../../data/Render.js";
import { RenderParamTag } from "../../data/RenderParam.js";

/** This symbol identifies {@link AssertionFormatInput} instances at runtime. */
export const AssertionFormatInputTypeId = Symbol.for("fncts.test.AssertionFormatInput");
/** This is the type of {@link AssertionFormatInputTypeId}. */
export type AssertionFormatInputTypeId = typeof AssertionFormatInputTypeId;

/** This interface holds the context that the renderer passes to an assertion formatter. */
export interface AssertionFormatterContext {
  readonly isNegated: boolean;
  readonly chain: List<AssertionValue<any>>;
  readonly renderSourceSnippet: (loc: TraceElement) => ShowDoc | undefined;
  /** This optional configuration controls how the renderer displays equality diffs. */
  readonly diffOptions?: EqualityDiffOptions;
}

/** This class pairs an {@link AssertionValue} with its {@link AssertionFormatterContext}. */
export class AssertionFormatInput<A = any> {
  readonly [AssertionFormatInputTypeId]: AssertionFormatInputTypeId = AssertionFormatInputTypeId;
  constructor(
    readonly value: AssertionValue<A>,
    readonly context: AssertionFormatterContext,
  ) {}
}

/** This guard returns `true` if `u` is an {@link AssertionFormatInput}. */
export function isAssertionFormatInput(u: unknown): u is AssertionFormatInput {
  return isObject(u) && AssertionFormatInputTypeId in u;
}

const SATISFIED_PHRASE     = ShowDoc.text(" satisfied ");
const NOT_SATISFIED_PHRASE = ShowDoc.text(" did not satisfy ");

/** This helper returns the tail of `chain` if the tail is non-empty, or `Nothing()` if it is empty. */
export function nonEmptyTail(chain: List<AssertionValue<any>>): Maybe<Cons<AssertionValue<any>>> {
  return chain.tail.flatMap((tail) => (tail.isNonEmpty() ? Just(tail) : Nothing()));
}

/** This helper returns `" satisfied "` if `isNegated` is `true`, or `" did not satisfy "` if it is `false`. */
export function formatSatisfiedPhrase(isNegated: boolean): ShowDoc {
  return isNegated ? SATISFIED_PHRASE : NOT_SATISFIED_PHRASE;
}

/** This helper compares two {@link RenderParam} values by structure. */
export function renderParamEquals(a: RenderParam, b: RenderParam): boolean {
  if (a._tag !== b._tag) {
    return false;
  }
  if (a._tag === RenderParamTag.Value && b._tag === RenderParamTag.Value) {
    return Equatable.deepEquals(a.value, b.value);
  }
  if (a._tag === RenderParamTag.AssertionIO && b._tag === RenderParamTag.AssertionIO) {
    return renderEquals(a.assertion.render, b.assertion.render);
  }
  return false;
}

/** This helper compares two {@link Render} trees by structure. */
export function renderEquals(a: Render, b: Render): boolean {
  if (a === b) {
    return true;
  }
  if (a._tag !== b._tag) {
    return false;
  }
  if (a._tag === RenderTag.Infix && b._tag === RenderTag.Infix) {
    return a.op === b.op && renderParamEquals(a.left, b.left) && renderParamEquals(a.right, b.right);
  }
  if (a._tag === RenderTag.Function && b._tag === RenderTag.Function) {
    if (a.name !== b.name) {
      return false;
    }
    const aGroups = Array.from(a.paramLists);
    const bGroups = Array.from(b.paramLists);
    if (aGroups.length !== bGroups.length) {
      return false;
    }
    for (let g = 0; g < aGroups.length; g++) {
      const aParams = Array.from(aGroups[g]!);
      const bParams = Array.from(bGroups[g]!);
      if (aParams.length !== bParams.length) {
        return false;
      }
      for (let i = 0; i < aParams.length; i++) {
        if (!renderParamEquals(aParams[i]!, bParams[i]!)) {
          return false;
        }
      }
    }
    return true;
  }
  return false;
}

/**
 * If the next frame in `ctx.chain` matches `inner` by assertion identity, this helper returns that frame.
 * Otherwise, it wraps `inner` in a synthetic {@link AssertionValue} so the annotations on `inner` still run.
 */
export function unwrapChainOrWrap(
  inner: AssertionIO<any>,
  av: AssertionValue<any>,
  ctx: AssertionFormatterContext,
): AssertionFormatInput {
  const tail = nonEmptyTail(ctx.chain);
  if (tail.isJust()) {
    const next = tail.value.head;
    if (next.assertion.value === inner) {
      return new AssertionFormatInput(next, { ...ctx, chain: tail.value });
    }
  }
  const synthetic = new AssertionValue(
    LazyValue(() => inner),
    av.value,
    av.result,
    av.expression,
    av.sourceLocation,
  );
  return new AssertionFormatInput(synthetic, ctx);
}

/** This helper formats `header` and appends the indented output of `next`. */
export function formatHeaderWithChild(
  header: ShowDoc,
  next: AssertionValue<any>,
  ctx: AssertionFormatterContext,
  nextChain: List<AssertionValue<any>>,
): ShowComputation {
  const nextInput = new AssertionFormatInput(next, { ...ctx, chain: nextChain });
  return formatValue(nextInput).map((childDoc) => ShowDoc.lines([header, ShowDoc.indent(childDoc, 2)]));
}
