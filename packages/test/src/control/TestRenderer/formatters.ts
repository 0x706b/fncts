import type { AssertionValue } from "../../data/AssertionValue.js";
import type { Render } from "../../data/Render.js";
import type { RenderParam } from "../../data/RenderParam.js";
import type { EqualityDiffOptions } from "./diff.js";
import type { AssertionFormatterContext } from "./internal.js";
import type { Formatter, ShowComputation, ShowGroup } from "@fncts/base/data/Showable";

import { formatValue, makeFormatter, ShowDoc, ShowDocTag } from "@fncts/base/data/Showable";

import { isFailureDetailsResult } from "../../data/AssertionResult.js";
import { isAssertionValue } from "../../data/AssertionValue.js";
import { findExpression, findSourceLocation, isFailureDetails } from "../../data/FailureDetails.js";
import { isGenFailureDetails } from "../../data/GenFailureDetails.js";
import { isRender, RenderTag } from "../../data/Render.js";
import { isRenderParam, RenderParamTag } from "../../data/RenderParam.js";
import {
  AssertionFormatInput,
  AssertionFormatInputTypeId,
  formatHeaderWithChild,
  formatSatisfiedPhrase,
  isAssertionFormatInput,
  nonEmptyTail,
  renderEquals,
} from "./internal.js";

export type { AssertionFormatterContext } from "./internal.js";
export { AssertionFormatInput, AssertionFormatInputTypeId, isAssertionFormatInput } from "./internal.js";

function defaultContextFor(av: AssertionValue<any>, diffOptions?: EqualityDiffOptions): AssertionFormatterContext {
  return {
    isNegated: av.result.value.isSuccess,
    chain: List.empty(),
    renderSourceSnippet: () => undefined,
    diffOptions,
  };
}

function extractAssertionInput(
  u: unknown,
  diffOptions?: EqualityDiffOptions,
): { readonly value: AssertionValue<any>; readonly context: AssertionFormatterContext } | undefined {
  if (isAssertionFormatInput(u)) {
    return { value: u.value, context: u.context };
  }
  if (isAssertionValue(u)) {
    return { value: u, context: defaultContextFor(u, diffOptions) };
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

const COMMA_SEP    = ShowDoc.text(", ");
const OPEN_PAREN   = ShowDoc.text("(");
const CLOSE_PAREN  = ShowDoc.text(")");
const EMPTY_PARENS = ShowDoc.text("()");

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

function makeFailureDetailsFormatter(
  renderSourceSnippet: (loc: TraceElement) => ShowDoc | undefined,
  diffOptions?: EqualityDiffOptions,
): Formatter {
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
      diffOptions,
    };
    return formatValue(new AssertionFormatInput(root, ctx)).map((assertionDoc) =>
      joinLines([snippetDoc, expressionDoc, assertionDoc]),
    );
  });
}

function assertionAnnotationFormatter(diffOptions?: EqualityDiffOptions): Formatter {
  return {
    name: "assertion:annotation",
    format: (u) => {
      const input = extractAssertionInput(u, diffOptions);
      if (!input) {
        return Nothing();
      }
      const { value: av, context: ctx } = input;
      const annotations                 = av.assertion.value.annotations;
      return annotations.order.findLastMap((key) =>
        annotations.get(key).flatMap((value) => key.format?.(value, av, ctx) ?? Nothing()),
      );
    },
  };
}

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

export function createTestFormatters(
  snippets?: ReadonlyMap<string, ShowDoc>,
  diffOptions?: EqualityDiffOptions,
): ReadonlyArray<Formatter> {
  const renderSourceSnippet = (loc: TraceElement): ShowDoc | undefined =>
    loc._tag === "SourceLocation" ? snippets?.get(loc.show) : undefined;

  return [
    failureDetailsResultFormatter,
    genFailureDetailsFormatter,
    makeFailureDetailsFormatter(renderSourceSnippet, diffOptions),
    assertionAnnotationFormatter(diffOptions),
    recursiveAssertionFormatter,
    genericAssertionFormatter,
    renderFormatter,
    renderParamFormatter,
  ];
}
