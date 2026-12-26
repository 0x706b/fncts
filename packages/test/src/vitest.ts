import type { SourceLocation } from "@fncts/base/data/TraceElement";
import type { FailureDetailsResult } from "@fncts/test/data/AssertionResult";
import type { TestResult } from "@fncts/test/data/FailureDetails";

import { isPromise } from "@fncts/base/util/predicates";
import { check, checkAllConcurrently, checkAllIOConcurrently, checkIO } from "@fncts/test/api";
import { Assertion } from "@fncts/test/control/Assertion";
import { TestEnvironment } from "@fncts/test/control/TestEnvironment";
import { ConsoleRenderer } from "@fncts/test/control/TestRenderer/ConsoleRenderer";
import { resolveTracePath } from "@fncts/test/control/TestRenderer/SourceSnippet";
import { RenderParam } from "@fncts/test/data/RenderParam";
import * as V from "vitest";

export const describe = V.describe;

export const suite = V.suite;

const INTERNAL_FRAME_REGEX =
  /(?:packages[/\\]test[/\\](?:src|dist)[/\\](?:_(?:mjs|cjs)[/\\])?(?:vitest|api)\.(?:ts|mjs|cjs)|@fncts[/\\]test[/\\](?:vitest|api))/;

function extractFailureLocation(result: TestResult): SourceLocation | undefined {
  return result.failures.match(
    () => undefined,
    (failures) =>
      failures.fold<FailureDetailsResult, SourceLocation | undefined>({
        Value: (details) => details.failureDetails.sourceLocation.getOrElse(undefined),
        And: (l, r) => l ?? r,
        Or: (l, r) => l ?? r,
        Not: (v) => v,
      }),
  );
}

export function formatErrorStack(
  originalStack: string | undefined,
  location: SourceLocation | undefined,
  resolvedPath?: string,
): string | undefined {
  const lines          = originalStack ? originalStack.split("\n") : [];
  const frameStart     = lines.findIndex((line) => /^\s+at\s/.test(line));
  const headerLines    = frameStart === -1 ? lines : lines.slice(0, frameStart);
  const originalFrames = frameStart === -1 ? [] : lines.slice(frameStart);
  const filteredFrames = originalFrames.filter((line) => !INTERNAL_FRAME_REGEX.test(line));

  if (location !== undefined) {
    const target = resolvedPath ?? location.fileName;
    const synth  = `    at ${target}:${location.lineNumber}:${location.columnNumber}`;
    return [...headerLines, synth, ...filteredFrames].join("\n");
  }

  if (filteredFrames.length === 0) {
    return originalStack;
  }

  return [...headerLines, ...filteredFrames].join("\n");
}

function createTestFailureError(result: TestResult): UIO<Error> {
  const location       = extractFailureLocation(result);
  const resolvedPathIO =
    location !== undefined
      ? resolveTracePath(location.fileName).map((m) => m.getOrElse(undefined))
      : IO.succeedNow(undefined);
  return Do((Δ) => {
    const renderedResult = Δ(ConsoleRenderer.renderTestResult(result));
    const resolvedPath   = Δ(resolvedPathIO);
    const error          = new Error(renderedResult);
    error.stack          = formatErrorStack(error.stack, location, resolvedPath);
    return error;
  });
}

export function runTestIO<E>(io: Lazy<IO<TestEnvironment, E, TestResult>>) {
  return Do((Δ) => {
    const result = Δ(IO.defer(io));
    return Δ(
      IO.defer(() => {
        if (result.isFailure) {
          return createTestFailureError(result).flatMap(IO.haltNow);
        }
        return IO.unit;
      }),
    );
  })
    .provideLayer(TestEnvironment)
    .unsafeRunPromise();
}

export function runTest(test: Lazy<TestResult | Promise<void> | void>) {
  const result = test();
  if (!result) {
    return;
  }

  if (isPromise(result)) {
    return result;
  }

  if (result.isFailure) {
    return createTestFailureError(result).flatMap(IO.haltNow).unsafeRunPromise();
  }
}

export const it = (() => {
  function it(name: string, test: Lazy<TestResult | Promise<void> | void>, options?: V.TestOptions) {
    return V.it.concurrent(name, options, () => runTest(test));
  }

  function itIO<E>(name: string, io: Lazy<IO<TestEnvironment, E, TestResult>>, options?: V.TestOptions) {
    return V.it(name, options, () => runTestIO(io));
  }

  return Object.assign(it, {
    skip: (name: string, test: Lazy<TestResult | Promise<void> | void>, options?: V.TestOptions) => {
      return V.it.skip(name, options, () => runTest(test));
    },
    only: (name: string, test: Lazy<TestResult | Promise<void> | void>, options?: V.TestOptions) => {
      return V.it.only(name, options, () => runTest(test));
    },
    check: check,
    checkIO: checkIO,
    checkAll: checkAllConcurrently,
    checkAllIO: checkAllIOConcurrently,
    io: Object.assign(itIO, {
      scoped: <E>(name: string, io: Lazy<IO<TestEnvironment | Scope, E, TestResult>>, options?: V.TestOptions) => {
        return itIO(name, io().scoped, options);
      },
      skip: <E>(name: string, io: Lazy<IO<TestEnvironment, E, TestResult>>, options?: V.TestOptions) => {
        return V.it.skip(name, options, () => runTestIO(io));
      },
      only: <E>(name: string, io: Lazy<IO<TestEnvironment, E, TestResult>>, options?: V.TestOptions) => {
        return V.it.only(name, options, () => runTestIO(io));
      },
    }),
  });
})();

export const test = it;

/**
 * @@ static fncts.test.AssertionOps calledTimes
 */
export function calledTimes(times: number): Assertion<V.Mock> {
  return Assertion.make("calledTimes", [RenderParam(times)], (mock) => mock.mock.calls.length === times);
}
