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

export type PlainTestBody = TestResult | Promise<void> | void;

export type ExtractEachCallbackArgs<T extends ReadonlyArray<any>> = {
  -readonly [K in keyof T]: T[K];
};

export interface PlainEachReturn<Args extends ReadonlyArray<any>> {
  (name: string, fn: (...args: Args) => PlainTestBody): void;
  (name: string, options: V.TestOptions, fn: (...args: Args) => PlainTestBody): void;
}

export interface PlainTodoEachReturn<Args extends ReadonlyArray<any>> {
  (name: string): void;
  (name: string, options: V.TestOptions): void;
  (name: string, fn: (...args: Args) => PlainTestBody): void;
  (name: string, options: V.TestOptions, fn: (...args: Args) => PlainTestBody): void;
}

export interface PlainTestEach<Todo extends boolean = false> {
  <T extends Array<any> | [any]>(
    cases: ReadonlyArray<T>,
  ): Todo extends true ? PlainTodoEachReturn<T> : PlainEachReturn<T>;
  <T extends ReadonlyArray<any>>(
    cases: ReadonlyArray<T>,
  ): Todo extends true ? PlainTodoEachReturn<ExtractEachCallbackArgs<T>> : PlainEachReturn<ExtractEachCallbackArgs<T>>;
  <T>(cases: ReadonlyArray<T>): Todo extends true ? PlainTodoEachReturn<Array<T>> : PlainEachReturn<Array<T>>;
  (
    ...args: [TemplateStringsArray, ...Array<any>]
  ): Todo extends true ? PlainTodoEachReturn<Array<any>> : PlainEachReturn<Array<any>>;
}

export interface PlainForReturn<Arg> {
  (name: string, fn: (arg: Arg, context: V.TestContext) => PlainTestBody): void;
  (name: string, options: V.TestOptions, fn: (arg: Arg, context: V.TestContext) => PlainTestBody): void;
}

export interface PlainTodoForReturn<Arg> {
  (name: string): void;
  (name: string, options: V.TestOptions): void;
  (name: string, fn: (arg: Arg, context: V.TestContext) => PlainTestBody): void;
  (name: string, options: V.TestOptions, fn: (arg: Arg, context: V.TestContext) => PlainTestBody): void;
}

export interface PlainTestFor<Todo extends boolean = false> {
  <T>(cases: ReadonlyArray<T>): Todo extends true ? PlainTodoForReturn<T> : PlainForReturn<T>;
  (
    strings: TemplateStringsArray,
    ...values: Array<any>
  ): Todo extends true ? PlainTodoForReturn<any> : PlainForReturn<any>;
}

export interface IOEachReturn<R, Args extends ReadonlyArray<any>> {
  <E>(name: string, fn: (...args: Args) => IO<R, E, TestResult>): void;
  <E>(name: string, options: V.TestOptions, fn: (...args: Args) => IO<R, E, TestResult>): void;
}

export interface IOTodoEachReturn<R, Args extends ReadonlyArray<any>> {
  (name: string): void;
  (name: string, options: V.TestOptions): void;
  <E>(name: string, fn: (...args: Args) => IO<R, E, TestResult>): void;
  <E>(name: string, options: V.TestOptions, fn: (...args: Args) => IO<R, E, TestResult>): void;
}

export interface IOTestEach<R, Todo extends boolean = false> {
  <T extends Array<any> | [any]>(
    cases: ReadonlyArray<T>,
  ): Todo extends true ? IOTodoEachReturn<R, T> : IOEachReturn<R, T>;
  <T extends ReadonlyArray<any>>(
    cases: ReadonlyArray<T>,
  ): Todo extends true ? IOTodoEachReturn<R, ExtractEachCallbackArgs<T>> : IOEachReturn<R, ExtractEachCallbackArgs<T>>;
  <T>(cases: ReadonlyArray<T>): Todo extends true ? IOTodoEachReturn<R, Array<T>> : IOEachReturn<R, Array<T>>;
  (
    ...args: [TemplateStringsArray, ...Array<any>]
  ): Todo extends true ? IOTodoEachReturn<R, Array<any>> : IOEachReturn<R, Array<any>>;
}

export interface IOForReturn<R, Arg> {
  <E>(name: string, fn: (arg: Arg, context: V.TestContext) => IO<R, E, TestResult>): void;
  <E>(name: string, options: V.TestOptions, fn: (arg: Arg, context: V.TestContext) => IO<R, E, TestResult>): void;
}

export interface IOTodoForReturn<R, Arg> {
  (name: string): void;
  (name: string, options: V.TestOptions): void;
  <E>(name: string, fn: (arg: Arg, context: V.TestContext) => IO<R, E, TestResult>): void;
  <E>(name: string, options: V.TestOptions, fn: (arg: Arg, context: V.TestContext) => IO<R, E, TestResult>): void;
}

export interface IOTestFor<R, Todo extends boolean = false> {
  <T>(cases: ReadonlyArray<T>): Todo extends true ? IOTodoForReturn<R, T> : IOForReturn<R, T>;
  (
    strings: TemplateStringsArray,
    ...values: Array<any>
  ): Todo extends true ? IOTodoForReturn<R, any> : IOForReturn<R, any>;
}

export interface PlainTestCallable {
  (name: string, test: Lazy<PlainTestBody>): void;
  (name: string, options: V.TestOptions, test: Lazy<PlainTestBody>): void;
}

export interface PlainTodoTestCallable {
  (name: string): void;
  (name: string, options: V.TestOptions): void;
  (name: string, test: Lazy<PlainTestBody>): void;
  (name: string, options: V.TestOptions, test: Lazy<PlainTestBody>): void;
}

export interface PlainTestModifiers<Todo extends boolean> {
  readonly skip: PlainTestChain<Todo>;
  readonly only: PlainTestChain<Todo>;
  readonly concurrent: PlainTestChain<Todo>;
  readonly sequential: PlainTestChain<Todo>;
  readonly fails: PlainTestChain<Todo>;
  readonly todo: PlainTestChain<true>;
  readonly each: PlainTestEach<Todo>;
  readonly for: PlainTestFor<Todo>;
  skipIf(condition: any): PlainTestChain<Todo>;
  runIf(condition: any): PlainTestChain<Todo>;
}

export type PlainTestChain<Todo extends boolean = false> = (Todo extends true
  ? PlainTodoTestCallable
  : PlainTestCallable) &
  PlainTestModifiers<Todo>;

export interface IOTestCallable<R> {
  <E>(name: string, io: Lazy<IO<R, E, TestResult>>): void;
  <E>(name: string, options: V.TestOptions, io: Lazy<IO<R, E, TestResult>>): void;
}

export interface IOTodoTestCallable<R> {
  (name: string): void;
  (name: string, options: V.TestOptions): void;
  <E>(name: string, io: Lazy<IO<R, E, TestResult>>): void;
  <E>(name: string, options: V.TestOptions, io: Lazy<IO<R, E, TestResult>>): void;
}

export interface IOTestModifiers<R, Todo extends boolean> {
  readonly skip: IOTestChain<R, Todo>;
  readonly only: IOTestChain<R, Todo>;
  readonly concurrent: IOTestChain<R, Todo>;
  readonly sequential: IOTestChain<R, Todo>;
  readonly fails: IOTestChain<R, Todo>;
  readonly todo: IOTestChain<R, true>;
  readonly each: IOTestEach<R, Todo>;
  readonly for: IOTestFor<R, Todo>;
  skipIf(condition: any): IOTestChain<R, Todo>;
  runIf(condition: any): IOTestChain<R, Todo>;
}

export type IOTestChain<R, Todo extends boolean = false> = (Todo extends true
  ? IOTodoTestCallable<R>
  : IOTestCallable<R>) &
  IOTestModifiers<R, Todo>;

export type IOTestAPI = IOTestChain<TestEnvironment, false> & {
  readonly scoped: IOTestChain<TestEnvironment | Scope, false>;
};

export type VitestTestAPI = PlainTestChain<false> & {
  readonly io: IOTestAPI;
  readonly check: typeof check;
  readonly checkIO: typeof checkIO;
  readonly checkAll: typeof checkAllConcurrently;
  readonly checkAllIO: typeof checkAllIOConcurrently;
};

type TestRunner = (body: (...args: Array<any>) => any, args: ReadonlyArray<any>) => unknown;

function resolveOptions(
  options: V.TestOptions | undefined,
  explicitConcurrent: boolean | undefined,
  defaultConcurrent: boolean | undefined,
): V.TestOptions | undefined {
  const concurrent = explicitConcurrent ?? options?.concurrent ?? defaultConcurrent;
  if (concurrent === undefined) {
    return options === undefined ? undefined : { ...options };
  }
  return { ...options, concurrent };
}

function dispatchRegistration(
  register: (name: string, ...args: Array<any>) => unknown,
  runner: TestRunner,
  explicitConcurrent: boolean | undefined,
  defaultConcurrent: boolean | undefined,
  forwardArgs: boolean,
  name: string,
  optionsOrBody?: V.TestOptions | ((...args: Array<any>) => any),
  maybeBody?: (...args: Array<any>) => any,
) {
  const isBodyFirst = typeof optionsOrBody === "function";
  const options     = isBodyFirst ? undefined : optionsOrBody;
  const body        = isBodyFirst ? optionsOrBody : maybeBody;
  const resolved    = resolveOptions(options, explicitConcurrent, defaultConcurrent);
  const adapted     = body === undefined ? undefined : forwardArgs ? (...args: Array<any>) => runner(body, args) : () => runner(body, []);

  if (resolved !== undefined) {
    return adapted !== undefined ? register(name, resolved, adapted) : register(name, resolved);
  }
  return adapted !== undefined ? register(name, adapted) : register(name);
}

const plainRunner: TestRunner = (body, args) => runTest(() => body(...args));

const ioRunner: TestRunner = (body, args) => runTestIO(() => body(...args));

const scopedIORunner: TestRunner = (body, args) =>
  runTestIO(() => (body(...args) as IO<TestEnvironment | Scope, any, TestResult>).scoped);

type NativeTestChain = ((name: string, ...args: Array<any>) => unknown) & {
  readonly skip: NativeTestChain;
  readonly only: NativeTestChain;
  readonly todo: NativeTestChain;
  readonly fails: NativeTestChain;
  skipIf(condition: any): NativeTestChain;
  runIf(condition: any): NativeTestChain;
  each(...args: Array<any>): (name: string, ...args: Array<any>) => unknown;
  for(...args: Array<any>): (name: string, ...args: Array<any>) => unknown;
};

function createTestWrapper(
  nativeTest: NativeTestChain,
  runner: TestRunner,
  defaultConcurrent: boolean | undefined,
  explicitConcurrent: boolean | undefined = undefined,
): any {
  const wrapper: any = (
    name: string,
    optionsOrBody?: V.TestOptions | ((...args: Array<any>) => any),
    maybeBody?: (...args: Array<any>) => any,
  ) =>
    dispatchRegistration(
      nativeTest,
      runner,
      explicitConcurrent,
      defaultConcurrent,
      false,
      name,
      optionsOrBody,
      maybeBody,
    );

  const bindTable =
    (method: "each" | "for") =>
    (...tableArgs: Array<any>) => {
      const register = nativeTest[method](...tableArgs);
      return (
        name: string,
        optionsOrBody?: V.TestOptions | ((...args: Array<any>) => any),
        maybeBody?: (...args: Array<any>) => any,
      ) =>
        dispatchRegistration(
          register,
          runner,
          explicitConcurrent,
          defaultConcurrent,
          true,
          name,
          optionsOrBody,
          maybeBody,
        );
    };

  Object.defineProperties(wrapper, {
    skip: {
      enumerable: true,
      get: () => createTestWrapper(nativeTest.skip, runner, defaultConcurrent, explicitConcurrent),
    },
    only: {
      enumerable: true,
      get: () => createTestWrapper(nativeTest.only, runner, defaultConcurrent, explicitConcurrent),
    },
    concurrent: {
      enumerable: true,
      get: () => createTestWrapper(nativeTest, runner, defaultConcurrent, true),
    },
    sequential: {
      enumerable: true,
      get: () => createTestWrapper(nativeTest, runner, defaultConcurrent, false),
    },
    fails: {
      enumerable: true,
      get: () => createTestWrapper(nativeTest.fails, runner, defaultConcurrent, explicitConcurrent),
    },
    todo: {
      enumerable: true,
      get: () => createTestWrapper(nativeTest.todo, runner, defaultConcurrent, explicitConcurrent),
    },
    skipIf: {
      enumerable: true,
      value: (condition: any) =>
        createTestWrapper(nativeTest.skipIf(condition), runner, defaultConcurrent, explicitConcurrent),
    },
    runIf: {
      enumerable: true,
      value: (condition: any) =>
        createTestWrapper(nativeTest.runIf(condition), runner, defaultConcurrent, explicitConcurrent),
    },
    each: {
      enumerable: true,
      value: bindTable("each"),
    },
    for: {
      enumerable: true,
      value: bindTable("for"),
    },
  });

  return wrapper;
}

export const it: VitestTestAPI = (() => {
  const nativeRoot = V.it as unknown as NativeTestChain;
  const plainRoot  = createTestWrapper(nativeRoot, plainRunner, true);
  const ioRoot     = createTestWrapper(nativeRoot, ioRunner, undefined);

  Object.defineProperty(ioRoot, "scoped", {
    enumerable: true,
    value: createTestWrapper(nativeRoot, scopedIORunner, undefined),
  });

  return Object.assign(plainRoot, {
    check: check,
    checkIO: checkIO,
    checkAll: checkAllConcurrently,
    checkAllIO: checkAllIOConcurrently,
    io: ioRoot,
  }) as VitestTestAPI;
})();

export const test: VitestTestAPI = it;

/**
 * @@ static fncts.test.AssertionOps calledTimes
 */
export function calledTimes(times: number): Assertion<V.Mock> {
  return Assertion.make("calledTimes", [RenderParam(times)], (mock) => mock.mock.calls.length === times);
}
