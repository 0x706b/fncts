import type { AssertionResult, FailureDetailsResult } from "../../data/AssertionResult.js";
import type { AssertionValue } from "../../data/AssertionValue.js";
import type { ExecutedSpec } from "../../data/ExecutedSpec.js";
import type { ExecutionResult } from "../../data/ExecutionResult.js";
import type { TestResult } from "../../data/FailureDetails.js";
import type { TestAnnotationRenderer } from "../TestAnnotationRenderer.js";
import type { TestRendererConfig } from "../TestRenderer/ConsoleRenderer.js";
import type { TestRenderer } from "../TestRenderer/definition.js";
import type { ShowDoc as ShowDocType } from "@fncts/base/data/Showable";

import { formatValue, initialShowState, ShowConfigTag, ShowDoc } from "@fncts/base/data/Showable";
import { matchTag } from "@fncts/base/util/pattern";

import { isFailureDetailsResult } from "../../data/AssertionResult.js";
import { isAssertionValue } from "../../data/AssertionValue.js";
import { ExecutedSpecCaseTag } from "../../data/ExecutedSpec.js";
import { Failed, Ignored, Other, Passed, rendered, Suite, Test } from "../../data/ExecutionResult.js";
import { FailureDetails, isFailureDetails } from "../../data/FailureDetails.js";
import { detail, error, fr, warn } from "../../data/LogLine.js";
import { TestAnnotationMap } from "../../data/TestAnnotationMap.js";
import { TestTimeoutException } from "../../data/TestTimeoutException.js";
import { TestLogger } from "../TestLogger.js";
import { resolveTestShowConfig } from "../TestRenderer/ConsoleRenderer.js";
import { resolveSourceSnippets } from "../TestRenderer/SourceSnippet.js";

export type TestReporter<E> = (duration: number, spec: ExecutedSpec<E>) => URIO<TestLogger, void>;

/**
 * @@ static fncts.test.DefaultTestReporter report
 */
export function report<E>(renderTest: TestRenderer, testAnnotationRenderer: TestAnnotationRenderer): TestReporter<E> {
  return (duration, executedSpec) =>
    Do((Δ) => {
      const executionResults = Δ(renderLoop(executedSpec, 0, List.empty(), List.empty()));
      const renderedResults  = Δ(renderTest(executionResults, testAnnotationRenderer));
      const stats            = Δ(renderTest(Vector(renderStats(duration, executedSpec)), testAnnotationRenderer));
      return Δ(IO.serviceWithIO((l) => l.logLine(renderedResults.concat(stats).join("\n")), TestLogger.Tag));
    });
}

export function renderStats<E>(duration: number, executedSpec: ExecutedSpec<E>): ExecutionResult {
  const [success, ignore, failure] = executedSpec.fold<E, readonly [number, number, number]>(
    matchTag({
      Labeled: ({ spec }) => spec,
      Multiple: ({ specs }) =>
        specs.foldLeft(
          [0, 0, 0] as readonly [number, number, number],
          ([x1, x2, x3], [y1, y2, y3]) => [x1 + y1, x2 + y2, x3 + y3] as const,
        ),
      Test: ({ test }) =>
        test.match(() => [0, 0, 1], matchTag({ Succeeded: () => [1, 0, 0], Ignored: () => [0, 1, 0] })) as readonly [
          number,
          number,
          number,
        ],
    }),
  );
  const total = success + ignore + failure;
  const stats = detail(
    `Ran ${total} test${
      total === 1 ? "" : "s"
    } in ${duration}ms: ${success} succeeded, ${ignore} ignored, ${failure} failed`,
  );
  return rendered(Other, "", Passed, 0, stats);
}

/**
 * @@ static fncts.test.DefaultTestReporter render
 */
export function render<E>(executedSpec: ExecutedSpec<E>): UIO<Vector<ExecutionResult>> {
  return renderLoop(executedSpec, 0, Nil(), Nil());
}

function collectLocationsFromValue(value: unknown): ReadonlyArray<TraceElement> {
  if (isFailureDetailsResult(value)) {
    return value.failureDetails.sourceLocation.match(
      () => [],
      (loc) => [loc],
    );
  }
  if (isFailureDetails(value)) {
    return value.sourceLocation.match(
      () => [],
      (loc) => [loc],
    );
  }
  if (
    isAssertionValue(value) &&
    value.sourceLocation.isJust() &&
    value.sourceLocation.value._tag === "SourceLocation"
  ) {
    return [value.sourceLocation.value];
  }
  return [];
}

function formatToShowDoc(value: unknown, config?: TestRendererConfig): UIO<ShowDocType> {
  const snippetsIO: UIO<ReadonlyMap<string, ShowDocType> | undefined> =
    config?.showSourceSnippet === false
      ? IO.succeedNow(undefined)
      : resolveSourceSnippets(collectLocationsFromValue(value), config?.snippet);
  return Do((Δ) => {
    const snippets   = Δ(snippetsIO);
    const showConfig = Δ(resolveTestShowConfig(config, snippets));
    const env        = Environment.empty.add(showConfig, ShowConfigTag);
    return formatValue(value).provideEnvironment(env).unsafeRunStateResult(initialShowState);
  });
}

function foldAssertionFailure(result: TestResult, label: string, depth: number): UIO<ExecutionResult> {
  return result.fold<FailureDetailsResult, UIO<ExecutionResult>>({
    Value: (details) => renderFailure(label, details).map((doc) => rendered(Test, label, Failed, depth, doc)),
    And: (l, r) => l.zipWith(r, (a, b) => a && b),
    Or: (l, r) => l.zipWith(r, (a, b) => a || b),
    Not: (v) => v.map((res) => res.invert),
  });
}

function renderLoop<E>(
  executedSpec: ExecutedSpec<E>,
  depth: number,
  ancestors: List<TestAnnotationMap>,
  labels: List<string>,
): UIO<Vector<ExecutionResult>> {
  switch (executedSpec.caseValue._tag) {
    case ExecutedSpecCaseTag.Labeled: {
      return renderLoop(executedSpec.caseValue.spec, depth, ancestors, labels.prepend(executedSpec.caseValue.label));
    }
    case ExecutedSpecCaseTag.Multiple: {
      const specs       = executedSpec.caseValue.specs;
      const hasFailures = executedSpec.some((specCase) => {
        if (specCase._tag === ExecutedSpecCaseTag.Test) {
          return specCase.test.isLeft();
        } else {
          return false;
        }
      });
      const annotations = executedSpec.fold<E, TestAnnotationMap>(
        matchTag({
          Labeled: ({ spec }) => spec,
          Multiple: ({ specs }) => specs.foldLeft(TestAnnotationMap.empty, (a, b) => a.combine(b)),
          Test: ({ annotations }) => annotations,
        }),
      );
      const label              = labels.reverse.join(" - ");
      const [status, suiteDoc] = specs.isEmpty
        ? [Ignored, renderSuiteIgnored(label)]
        : hasFailures
          ? [Failed, renderSuiteFailed(label)]
          : [Passed, renderSuiteSucceeded(label)];
      const allAnnotations = ancestors.prepend(annotations);
      return specs
        .foldLeft(IO.succeedNow(Vector.empty<ExecutionResult>()), (accIO, spec) =>
          accIO.zipWith(renderLoop(spec, depth + 1, ancestors.prepend(annotations), List.empty()), (acc, child) =>
            acc.concat(child),
          ),
        )
        .map((rest) => rest.prepend(rendered(Suite, label, status, depth, suiteDoc).withAnnotations(allAnnotations)));
    }
    case ExecutedSpecCaseTag.Test: {
      const label           = labels.reverse.join(" - ");
      const testAnnotations = ancestors.prepend(executedSpec.caseValue.annotations);
      return executedSpec.caseValue.test
        .match(
          matchTag({
            AssertionFailure: ({ result }) => foldAssertionFailure(result, label, depth),
            RuntimeFailure: ({ cause }) => IO.succeedNow(renderRuntimeCause(cause, label, depth, true)),
          }),
          matchTag({
            Succeeded: () => IO.succeedNow(rendered(Test, label, Passed, depth, fr(label))),
            Ignored: () => IO.succeedNow(rendered(Test, label, Ignored, depth, warn(label))),
          }),
        )
        .map((renderedResult) => Vector(renderedResult.withAnnotations(testAnnotations)));
    }
  }
}

function renderSuiteIgnored(label: string): ShowDocType {
  return warn(`- ${label}`);
}

function renderSuiteFailed(label: string): ShowDocType {
  return error(`- ${label}`);
}

function renderSuiteSucceeded(label: string): ShowDocType {
  return fr(label);
}

function renderFailure(label: string, details: AssertionResult, config?: TestRendererConfig): UIO<ShowDocType> {
  return renderAssertionResult(details, config).map((doc) => ShowDoc.lines([renderFailureLabel(label), doc]));
}

export function renderAssertionResult(assertionResult: AssertionResult, config?: TestRendererConfig): UIO<ShowDocType> {
  return formatToShowDoc(assertionResult, config).map((doc) => ShowDoc.indent(doc, 2));
}

function renderFailureLabel(label: string): ShowDocType {
  return error(`- ${label}`);
}

export function renderAssertionFailureDetails(
  failureDetails: Cons<AssertionValue<any>>,
  config?: TestRendererConfig,
): UIO<ShowDocType> {
  return formatToShowDoc(new FailureDetails(failureDetails, Nothing()), config);
}

export function renderFragment<A>(fragment: AssertionValue<A>, config?: TestRendererConfig): UIO<ShowDocType> {
  return formatToShowDoc(fragment, config);
}

function renderRuntimeCause<E>(cause: Cause<E>, label: string, depth: number, includeCause: boolean): ExecutionResult {
  const parts: Array<ShowDocType> = [renderFailureLabel(label)];
  if (includeCause) {
    parts.push(renderCause(cause));
  }
  return rendered(Test, label, Failed, depth, ShowDoc.lines(parts));
}

function renderCause(cause: Cause<any>): ShowDocType {
  const defects  = cause.defects;
  const timeouts = defects.filterMap((u) =>
    u instanceof TestTimeoutException ? Just(ShowDoc.text(u.message)) : Nothing(),
  );
  const remaining                 = cause.filterDefects((u) => u instanceof TestTimeoutException);
  const lines: Array<ShowDocType> = Array.from(timeouts);
  remaining.match(
    () => undefined,
    (remainingCause) => {
      const pretty = remainingCause.prettyPrint.split("\n").map((s) => ShowDoc.text(s));
      lines.push(ShowDoc.indent(ShowDoc.lines(pretty), 2));
    },
  );
  return lines.length === 0 ? ShowDoc.empty : ShowDoc.lines(lines);
}
