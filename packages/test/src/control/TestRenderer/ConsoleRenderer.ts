import type { FailureDetailsResult } from "../../data/AssertionResult.js";
import type { ExecutionResult, Status } from "../../data/ExecutionResult.js";
import type { TestResult } from "../../data/FailureDetails.js";
import type { FreeBooleanAlgebra } from "../../data/FreeBooleanAlgebra.js";
import type { TestAnnotationMap } from "../../data/TestAnnotationMap.js";
import type { TestAnnotationRenderer } from "../TestAnnotationRenderer.js";
import type { SourceSnippetOptions } from "./SourceSnippet.js";
import type { ShowConfig, ShowOptions } from "@fncts/base/data/Showable";

import { formatValue, initialShowState, resolveShowConfig, ShowConfigTag, ShowDoc } from "@fncts/base/data/Showable";
import { matchTag_ } from "@fncts/base/util/pattern";

import { info, sp, warn } from "../../data/LogLine.js";
import { TestAnnotation } from "../../data/TestAnnotation.js";
import { createTestFormatters, getRegisteredAssertionFormatters } from "./formatters.js";
import { resolveSourceSnippets } from "./SourceSnippet.js";

const tabSize = 2;

export interface TestRendererConfig extends Omit<Partial<ShowOptions>, "overrideFormatters"> {
  readonly showSourceSnippet?: boolean;
  readonly snippet?: SourceSnippetOptions;
  readonly showDiff?: boolean;
  readonly diffContextLines?: number;
}

const detectColors: UIO<boolean> = IO.succeed(() => {
  if (typeof process === "undefined") {
    return false;
  }
  if (process.env?.NO_COLOR) {
    return false;
  }
  return Boolean(process.stdout?.isTTY || process.env?.VITEST);
});

export function resolveTestShowConfig(
  options?: TestRendererConfig,
  snippets?: ReadonlyMap<string, ShowDoc>,
): UIO<ShowConfig> {
  return (options?.colors !== undefined ? IO.succeedNow(options.colors) : detectColors).map((colors) => {
    const baseOptions: Record<string, unknown> = { ...(options ?? {}) };
    delete baseOptions.overrideFormatters;
    delete baseOptions.showSourceSnippet;
    delete baseOptions.snippet;
    delete baseOptions.showDiff;
    delete baseOptions.diffContextLines;
    const diffOptions      = { showDiff: options?.showDiff, diffContextLines: options?.diffContextLines };
    const customFormatters = options?.formatters ?? [];
    return resolveShowConfig({
      ...(baseOptions as Partial<ShowOptions>),
      colors,
      formatters: [
        ...customFormatters,
        ...getRegisteredAssertionFormatters(),
        ...createTestFormatters(snippets, diffOptions),
      ],
    });
  });
}

function collectFailureLocations(failures: FreeBooleanAlgebra<FailureDetailsResult>): ReadonlyArray<TraceElement> {
  const locs: Array<TraceElement> = [];
  failures.fold<FailureDetailsResult, void>({
    Value: (details) => {
      const maybeLoc = details.failureDetails.sourceLocation;
      if (maybeLoc.isJust()) {
        locs.push(maybeLoc.value);
      }
    },
    And: () => undefined,
    Or: () => undefined,
    Not: () => undefined,
  });
  return locs;
}

/**
 * @@ type fncts.test.ConsoleRenderer
 */
export interface ConsoleRenderer {}

export const ConsoleRenderer: ConsoleRenderer = {};

/**
 * @@ static fncts.test.ConsoleRenderer renderTestResult
 */
export function renderTestResult(result: TestResult, config?: TestRendererConfig): UIO<string> {
  return result.failures.match(
    () => IO.succeedNow("Unknown Test Failure"),
    (failures) => {
      const snippetsIO: UIO<ReadonlyMap<string, ShowDoc> | undefined> =
        config?.showSourceSnippet === false
          ? IO.succeedNow(undefined)
          : resolveSourceSnippets(collectFailureLocations(failures), config?.snippet);
      return Do((Δ) => {
        const snippets   = Δ(snippetsIO);
        const showConfig = Δ(resolveTestShowConfig(config, snippets));
        const env        = Environment.empty.add(showConfig, ShowConfigTag);
        const doc        = failures
          .fold<
            FailureDetailsResult,
            Pure<never, typeof initialShowState, typeof initialShowState, ShowConfig, never, ShowDoc>
          >({
            Value: (details) => formatValue(details),
            And: (l, r) => l.zipWith(r, (a, b) => ShowDoc.lines([a, b])),
            Or: (l, r) => l.zipWith(r, (a, b) => ShowDoc.lines([a, b])),
            Not: (v) => v,
          })
          .provideEnvironment(env)
          .unsafeRunStateResult(initialShowState);
        return doc.render(showConfig);
      });
    },
  );
}

/**
 * @@ static fncts.test.ConsoleRenderer render
 */
export function render(
  results: Vector<ExecutionResult>,
  testAnnotationRenderer: TestAnnotationRenderer,
  config?: TestRendererConfig,
): UIO<Vector<string>> {
  return resolveTestShowConfig(config).map((showConfig) =>
    results.map((result) => renderExecutionResultDoc(result, testAnnotationRenderer).render(showConfig)),
  );
}

/**
 * @@ static fncts.test.ConsoleRenderer renderSingle
 */
export function renderSingle(
  result: ExecutionResult,
  testAnnotationRenderer: TestAnnotationRenderer,
  config?: TestRendererConfig,
): UIO<string> {
  return resolveTestShowConfig(config).map((showConfig) =>
    renderExecutionResultDoc(result, testAnnotationRenderer).render(showConfig),
  );
}

function renderExecutionResultDoc(result: ExecutionResult, testAnnotationRenderer: TestAnnotationRenderer): ShowDoc {
  const body = matchTag_(result.resultType, {
    Suite: () => renderSuiteDoc(result.status, result.doc),
    Test: () => renderTestDoc(result.status, result.doc),
    Other: () => result.doc,
  });
  const annotations = renderAnnotationsDoc(result.annotations, testAnnotationRenderer);
  const combined    = annotations !== undefined ? ShowDoc.concat(body, annotations) : body;
  return result.offset > 0 ? ShowDoc.indent(combined, result.offset * tabSize) : combined;
}

function renderSuiteDoc(status: Status, doc: ShowDoc): ShowDoc {
  return matchTag_(status, {
    Passed: () => ShowDoc.concat(info("+"), sp, doc),
    Failed: () => doc,
    Ignored: () => ShowDoc.concat(doc, ShowDoc.text(` - ${TestAnnotation.Ignored.identifier} suite`)),
  });
}

function renderTestDoc(status: Status, doc: ShowDoc): ShowDoc {
  return matchTag_(status, {
    Passed: () => ShowDoc.concat(info("+"), sp, doc),
    Ignored: () => ShowDoc.concat(warn("-"), sp, doc),
    Failed: () => doc,
  });
}

function renderAnnotationsDoc(
  annotations: List<TestAnnotationMap>,
  annotationRenderer: TestAnnotationRenderer,
): ShowDoc | undefined {
  if (annotations.isEmpty()) {
    return undefined;
  }
  const rendered = annotationRenderer.run(annotations.tail, annotations.head);
  if (rendered.isEmpty()) {
    return undefined;
  }
  return ShowDoc.text(` - ${rendered.join(", ")}`);
}
