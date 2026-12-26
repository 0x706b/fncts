import type { Render } from "../../data/Render.js";
import type { RenderParam } from "../../data/RenderParam.js";
import type { AssertionIO } from "../AssertionIO/definition.js";
import type { Formatter, ShowComputation, ShowGroup } from "@fncts/base/data/Showable";

import { formatValue, makeFormatter, ShowDoc, ShowDocTag } from "@fncts/base/data/Showable";
import { isObject } from "@fncts/base/util/predicates";

import { isFailureDetailsResult } from "../../data/AssertionResult.js";
import { AssertionValue, isAssertionValue } from "../../data/AssertionValue.js";
import { findExpression, findSourceLocation, isFailureDetails } from "../../data/FailureDetails.js";
import { isGenFailureDetails } from "../../data/GenFailureDetails.js";
import { isRender, RenderTag } from "../../data/Render.js";
import { isRenderParam, RenderParamTag } from "../../data/RenderParam.js";

export const AssertionFormatInputTypeId = Symbol.for("fncts.test.AssertionFormatInput");
export type AssertionFormatInputTypeId = typeof AssertionFormatInputTypeId;

export interface AssertionFormatterContext {
  readonly isNegated: boolean;
  readonly chain: List<AssertionValue<any>>;
  readonly renderSourceSnippet: (loc: TraceElement) => ShowDoc | undefined;
}

export class AssertionFormatInput<A = any> {
  readonly [AssertionFormatInputTypeId]: AssertionFormatInputTypeId = AssertionFormatInputTypeId;
  constructor(
    readonly value: AssertionValue<A>,
    readonly context: AssertionFormatterContext,
  ) {}
}

export function isAssertionFormatInput(u: unknown): u is AssertionFormatInput {
  return isObject(u) && AssertionFormatInputTypeId in u;
}

function defaultContextFor(av: AssertionValue<any>): AssertionFormatterContext {
  return {
    isNegated: av.result.value.isSuccess,
    chain: List.empty(),
    renderSourceSnippet: () => undefined,
  };
}

function extractAssertionInput(
  u: unknown,
): { readonly value: AssertionValue<any>; readonly context: AssertionFormatterContext } | undefined {
  if (isAssertionFormatInput(u)) {
    return { value: u.value, context: u.context };
  }
  if (isAssertionValue(u)) {
    return { value: u, context: defaultContextFor(u) };
  }
  return undefined;
}

export function makeAssertionFormatter(
  matcher: string | ((av: AssertionValue<any>) => boolean),
  format: (av: AssertionValue<any>, ctx: AssertionFormatterContext) => ShowComputation,
): Formatter {
  const isNamed   = typeof matcher === "string";
  const predicate = isNamed
    ? (av: AssertionValue<any>) => {
        const r = av.assertion.value.render;
        return r._tag === RenderTag.Function && r.name === matcher;
      }
    : matcher;

  return {
    name: isNamed ? `assertion:${matcher}` : "assertion:custom",
    format: (u) => {
      const input = extractAssertionInput(u);
      if (input === undefined || !predicate(input.value)) {
        return Nothing();
      }
      return Just(format(input.value, input.context));
    },
  };
}

const registeredAssertionFormatters: Array<Formatter> = [];

export function registerAssertionFormatter(formatter: Formatter): void {
  if (!registeredAssertionFormatters.includes(formatter)) {
    registeredAssertionFormatters.push(formatter);
  }
}

export function unregisterAssertionFormatter(formatter: Formatter): void {
  const index = registeredAssertionFormatters.indexOf(formatter);
  if (index !== -1) {
    registeredAssertionFormatters.splice(index, 1);
  }
}

export function getRegisteredAssertionFormatters(): ReadonlyArray<Formatter> {
  return registeredAssertionFormatters.slice();
}

const EQUALITY_ASSERTIONS  = new Set(["deepEqualTo", "strictEqualTo", "equals"]);
const BOOLEAN_COMBINATORS  = new Set(["&&", "||"]);
const COMMA_SEP            = ShowDoc.text(", ");
const OPEN_PAREN           = ShowDoc.text("(");
const CLOSE_PAREN          = ShowDoc.text(")");
const EMPTY_PARENS         = ShowDoc.text("()");
const SATISFIED_PHRASE     = ShowDoc.text(" satisfied ");
const NOT_SATISFIED_PHRASE = ShowDoc.text(" did not satisfy ");

function nonEmptyTail(chain: List<AssertionValue<any>>): Maybe<Cons<AssertionValue<any>>> {
  return chain.tail.flatMap((tail) => (tail.isNonEmpty() ? Just(tail) : Nothing()));
}

function firstRenderParam(render: Render): Maybe<RenderParam> {
  if (render._tag !== RenderTag.Function) {
    return Nothing();
  }
  return render.paramLists.head.flatMap((ps) => ps.head);
}

function joinLines(docs: ReadonlyArray<ShowDoc | undefined>): ShowDoc {
  const present = docs.filter((doc): doc is ShowDoc => doc !== undefined);
  if (present.length === 0) {
    return ShowDoc.empty;
  }
  if (present.length === 1) {
    return present[0]!;
  }
  return ShowDoc.lines(present);
}

function intersperseDoc(docs: ReadonlyArray<ShowDoc>, sep: ShowDoc): ShowDoc {
  const parts: Array<ShowDoc> = [];
  docs.forEach((doc, index) => {
    if (index > 0) {
      parts.push(sep);
    }
    parts.push(doc);
  });
  return ShowDoc.concat(...parts);
}

function wrapParens(doc: ShowDoc, needed: boolean): ShowDoc {
  if (!needed) {
    return doc;
  }
  return ShowDoc.concat(OPEN_PAREN, doc, CLOSE_PAREN);
}

function isInfixAssertionParam(param: RenderParam): boolean {
  return param._tag === RenderParamTag.AssertionIO && param.assertion.render._tag === RenderTag.Infix;
}

function formatSatisfiedPhrase(isNegated: boolean): ShowDoc {
  return isNegated ? SATISFIED_PHRASE : NOT_SATISFIED_PHRASE;
}

function renderParamEquals(a: RenderParam, b: RenderParam): boolean {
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

function renderEquals(a: Render, b: Render): boolean {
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

function restyleDoc(doc: ShowDoc, group: ShowGroup): ShowDoc {
  switch (doc._tag) {
    case ShowDocTag.Text:
      return ShowDoc.styled(doc.text, group);
    case ShowDocTag.Styled:
      return ShowDoc.styled(doc.text, group);
    case ShowDocTag.Concat:
      return ShowDoc.concat(...doc.docs.map((child) => restyleDoc(child, group)));
    case ShowDocTag.Lines:
      return ShowDoc.lines(doc.lines.map((line) => restyleDoc(line, group)));
    case ShowDocTag.Block:
      return ShowDoc.block({
        ...doc,
        prefix: doc.prefix !== undefined ? restyleDoc(doc.prefix, group) : undefined,
        entries: doc.entries.map((entry) => restyleDoc(entry, group)),
      });
    case ShowDocTag.Indent:
      return ShowDoc.indent(restyleDoc(doc.doc, group), doc.spaces);
  }
}

function unwrapChainOrWrap(
  inner: AssertionIO<any>,
  av: AssertionValue<any>,
  ctx: AssertionFormatterContext,
  isNegated: boolean,
): AssertionFormatInput {
  const tail = nonEmptyTail(ctx.chain);
  if (tail.isJust()) {
    const next = tail.value.head;
    if (renderEquals(next.assertion.value.render, inner.render)) {
      return new AssertionFormatInput(next, { ...ctx, chain: tail.value, isNegated });
    }
  }
  const synthetic = new AssertionValue(
    LazyValue(() => inner),
    av.value,
    av.result,
    av.expression,
    av.sourceLocation,
  );
  return new AssertionFormatInput(synthetic, { ...ctx, isNegated });
}

function formatRenderParam(param: RenderParam, highlightTarget?: Render): ShowComputation {
  if (param._tag === RenderParamTag.Value) {
    return formatValue(param.value);
  }
  if (highlightTarget !== undefined && renderEquals(param.assertion.render, highlightTarget)) {
    return formatValue(param.assertion.render).map((doc) => restyleDoc(doc, "warning"));
  }
  return formatRender(param.assertion.render, highlightTarget, false);
}

function formatRender(render: Render, highlightTarget?: Render, topLevel = true): ShowComputation {
  if (highlightTarget !== undefined && renderEquals(render, highlightTarget)) {
    return formatRender(render, undefined, topLevel).map((doc) => restyleDoc(doc, "warning"));
  }
  if (render._tag === RenderTag.Function) {
    const nameDoc = ShowDoc.styled(render.name, "info");
    const params  = Array.from(render.paramLists).flatMap((ps) => Array.from(ps));
    if (params.length === 0) {
      return Pure.succeedNow(ShowDoc.concat(nameDoc, EMPTY_PARENS));
    }
    return params
      .traverse((param) => formatRenderParam(param, highlightTarget))
      .map((formatted) => ShowDoc.concat(nameDoc, OPEN_PAREN, intersperseDoc(formatted, COMMA_SEP), CLOSE_PAREN));
  }
  const needsOuterParens = highlightTarget !== undefined && !topLevel;
  const wrapChildParens  = highlightTarget === undefined;
  return formatRenderParam(render.left, highlightTarget).zipWith(
    formatRenderParam(render.right, highlightTarget),
    (leftDoc, rightDoc) => {
      const left  = wrapParens(leftDoc, wrapChildParens && isInfixAssertionParam(render.left));
      const right = wrapParens(rightDoc, wrapChildParens && isInfixAssertionParam(render.right));
      const inner = ShowDoc.concat(left, ShowDoc.text(` ${render.op} `), right);
      return wrapParens(inner, needsOuterParens);
    },
  );
}

function expectedValueFromRender(render: Render): unknown {
  return firstRenderParam(render).match(
    () => undefined,
    (param) => (param._tag === RenderParamTag.Value ? param.value : param),
  );
}

function formatHeaderWithChild(
  header: ShowDoc,
  next: AssertionValue<any>,
  ctx: AssertionFormatterContext,
  nextChain: List<AssertionValue<any>>,
): ShowComputation {
  const nextInput = new AssertionFormatInput(next, { ...ctx, chain: nextChain });
  return formatValue(nextInput).map((childDoc) => ShowDoc.lines([header, ShowDoc.indent(childDoc, 2)]));
}

const failureDetailsResultFormatter = makeFormatter("failureDetailsResult", isFailureDetailsResult, (res) => {
  const detailsComp = formatValue(res.failureDetails);
  return res.genFailureDetails.match(
    () => detailsComp,
    (gen) => formatValue(gen).zipWith(detailsComp, (genDoc, detDoc) => ShowDoc.lines([genDoc, detDoc])),
  );
});

const genFailureDetailsFormatter = makeFormatter("genFailureDetails", isGenFailureDetails, (details) => {
  const count  = details.iterations + 1;
  const suffix = count === 1 ? "" : "s";
  const header = `Test failed after ${count} iteration${suffix} with input: `;
  return formatValue(details.shrunkenInput).flatMap((shrunkenDoc) => {
    const shrunkenLine = ShowDoc.concat(ShowDoc.text(header), shrunkenDoc);
    if (Equatable.deepEquals(details.initialInput, details.shrunkenInput)) {
      return Pure.succeedNow(shrunkenLine);
    }
    return formatValue(details.initialInput).map((initialDoc) =>
      ShowDoc.lines([shrunkenLine, ShowDoc.concat(ShowDoc.text("Original input before shrinking was: "), initialDoc)]),
    );
  });
});

function makeFailureDetailsFormatter(renderSourceSnippet: (loc: TraceElement) => ShowDoc | undefined): Formatter {
  return makeFormatter("failureDetails", isFailureDetails, (details) => {
    // `failureDetails.assertion` is stored inner-to-outer; reverse once for outer-to-inner rendering.
    const ordered = details.assertion.reverse;
    if (ordered.isEmpty()) {
      return Pure.succeedNow(ShowDoc.text("Unknown Test Failure"));
    }
    const root       = ordered.head;
    const snippetDoc = findSourceLocation(ordered).match(
      () => undefined,
      (loc) => renderSourceSnippet(loc),
    );
    const expressionDoc = findExpression(ordered)
      .map((expr) => ShowDoc.concat(ShowDoc.styled("Expression: ", "dim"), ShowDoc.text(expr)))
      .getOrElse(undefined);
    const ctx: AssertionFormatterContext = {
      isNegated: root.result.value.isSuccess,
      chain: ordered,
      renderSourceSnippet,
    };
    return formatValue(new AssertionFormatInput(root, ctx)).map((assertionDoc) =>
      joinLines([snippetDoc, expressionDoc, assertionDoc]),
    );
  });
}

const equalityAssertionFormatter = makeAssertionFormatter(
  (av) => {
    const r = av.assertion.value.render;
    return r._tag === RenderTag.Function && EQUALITY_ASSERTIONS.has(r.name);
  },
  (av, ctx) => {
    const expectedValue = expectedValueFromRender(av.assertion.value.render);
    const expectedLabel = ctx.isNegated ? "Expected not:" : "Expected:";
    return formatValue(expectedValue).zipWith(formatValue(av.value), (expectedDoc, actualDoc) =>
      ShowDoc.lines([
        ShowDoc.styled(expectedLabel, "success"),
        ShowDoc.indent(expectedDoc, 2),
        ShowDoc.styled("Actual:", "error"),
        ShowDoc.indent(actualDoc, 2),
      ]),
    );
  },
);

const labelAssertionFormatter: Formatter = {
  name: "assertion:label",
  format: (u) => {
    const input = extractAssertionInput(u);
    if (input === undefined) {
      return Nothing();
    }
    const { value: av, context: ctx } = input;
    const r = av.assertion.value.render;
    if (r._tag !== RenderTag.Infix || r.op !== ":" || r.left._tag !== RenderParamTag.AssertionIO) {
      return Nothing();
    }
    const labelStr   = r.right._tag === RenderParamTag.Value ? String(r.right.value) : r.right.rendered;
    const labelLine  = ShowDoc.concat(ShowDoc.styled("Label: ", "dim"), ShowDoc.styled(labelStr, "info"));
    const childInput = unwrapChainOrWrap(r.left.assertion, av, ctx, ctx.isNegated);
    return Just(formatValue(childInput).map((childDoc) => ShowDoc.lines([labelLine, childDoc])));
  },
};

const negationAssertionFormatter: Formatter = {
  name: "assertion:not",
  format: (u) => {
    const input = extractAssertionInput(u);
    if (input === undefined) {
      return Nothing();
    }
    const { value: av, context: ctx } = input;
    const r = av.assertion.value.render;
    if (r._tag !== RenderTag.Function || r.name !== "not") {
      return Nothing();
    }
    return firstRenderParam(r).flatMap((param) => {
      if (param._tag !== RenderParamTag.AssertionIO) {
        return Nothing();
      }
      return Just(formatValue(unwrapChainOrWrap(param.assertion, av, ctx, !ctx.isNegated)));
    });
  },
};

const booleanCombinatorFormatter: Formatter = {
  name: "assertion:combinator",
  format: (u) => {
    const input = extractAssertionInput(u);
    if (input === undefined) {
      return Nothing();
    }
    const { value: av, context: ctx } = input;
    const r = av.assertion.value.render;
    if (r._tag !== RenderTag.Infix || !BOOLEAN_COMBINATORS.has(r.op)) {
      return Nothing();
    }
    const tail = nonEmptyTail(ctx.chain);
    return Just(
      formatValue(av.value)
        .zipWith(formatValue(r), (actualDoc, renderDoc) =>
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
};

const recursiveAssertionFormatter: Formatter = {
  name: "assertion:recursive",
  format: (u) => {
    if (!isAssertionFormatInput(u)) {
      return Nothing();
    }
    return nonEmptyTail(u.context.chain).map((tailList) => {
      const av   = u.value;
      const ctx  = u.context;
      const next = tailList.head;
      return formatValue(av.value)
        .zipWith(formatRender(av.assertion.value.render, next.assertion.value.render), (actualDoc, renderDoc) =>
          ShowDoc.concat(actualDoc, formatSatisfiedPhrase(ctx.isNegated), renderDoc),
        )
        .flatMap((header) => formatHeaderWithChild(header, next, ctx, tailList));
    });
  },
};

const genericAssertionFormatter: Formatter = {
  name: "assertion:generic",
  format: (u) => {
    const input = extractAssertionInput(u);
    if (input === undefined) {
      return Nothing();
    }
    const { value: av, context: ctx } = input;
    return Just(
      formatValue(av.value).zipWith(formatValue(av.assertion.value.render), (actualDoc, renderDoc) =>
        ShowDoc.concat(actualDoc, formatSatisfiedPhrase(ctx.isNegated), renderDoc),
      ),
    );
  },
};

const renderFormatter      = makeFormatter("test:render", isRender, (r) => formatRender(r));
const renderParamFormatter = makeFormatter("test:renderParam", isRenderParam, (param) => formatRenderParam(param));

export function createTestFormatters(snippets?: ReadonlyMap<string, ShowDoc>): ReadonlyArray<Formatter> {
  const renderSourceSnippet = (loc: TraceElement): ShowDoc | undefined =>
    loc._tag === "SourceLocation" ? snippets?.get(loc.show) : undefined;

  return [
    failureDetailsResultFormatter,
    genFailureDetailsFormatter,
    makeFailureDetailsFormatter(renderSourceSnippet),
    equalityAssertionFormatter,
    labelAssertionFormatter,
    negationAssertionFormatter,
    booleanCombinatorFormatter,
    recursiveAssertionFormatter,
    genericAssertionFormatter,
    renderFormatter,
    renderParamFormatter,
  ];
}
