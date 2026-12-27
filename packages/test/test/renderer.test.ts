import type { TestRendererConfig } from "@fncts/test/control/TestRenderer/ConsoleRenderer";
import type { TestResult } from "@fncts/test/data/FailureDetails";
import type {} from "@fncts/test/global";

import { Diff, DiffResult } from "@fncts/base/data/Diff";
import {
  initialShowState,
  makeFormatter,
  resolveShowConfig,
  show,
  showableSymbol,
  ShowConfigTag,
  ShowDoc,
} from "@fncts/base/data/Showable";
import { TraceElement } from "@fncts/base/data/TraceElement";
import { Eq } from "@fncts/base/typeclass";
import { assert, traverseResult } from "@fncts/test/api";
import {
  Assertion,
  deepEqualTo,
  deepNotEqualTo,
  equals,
  every,
  isJust,
  not,
  strictEqualTo,
} from "@fncts/test/control/Assertion";
import { AssertionIO } from "@fncts/test/control/AssertionIO";
import { DefaultTestReporter } from "@fncts/test/control/DefaultTestReporter";
import { renderAssertionFailureDetails } from "@fncts/test/control/DefaultTestReporter/render";
import { SummaryBuilder } from "@fncts/test/control/SummaryBuilder";
import { TestAnnotationRenderer } from "@fncts/test/control/TestAnnotationRenderer";
import { ConsoleRenderer, resolveTestShowConfig } from "@fncts/test/control/TestRenderer/ConsoleRenderer";
import { formatEqualityAssertion } from "@fncts/test/control/TestRenderer/diff";
import {
  makeAssertionFormatter,
  registerAssertionFormatter,
  unregisterAssertionFormatter,
} from "@fncts/test/control/TestRenderer/formatters";
import {
  renderSourceLocation,
  resolveSourceSnippets,
  resolveTracePath,
} from "@fncts/test/control/TestRenderer/SourceSnippet";
import { AssertionAnnotation } from "@fncts/test/data/AssertionAnnotation";
import { AssertionAnnotationMap } from "@fncts/test/data/AssertionAnnotationMap";
import { FailureDetailsResult } from "@fncts/test/data/AssertionResult";
import { AssertionValue } from "@fncts/test/data/AssertionValue";
import { ExecutedSpec } from "@fncts/test/data/ExecutedSpec";
import { FailureDetails } from "@fncts/test/data/FailureDetails";
import { FreeBooleanAlgebra } from "@fncts/test/data/FreeBooleanAlgebra";
import { GenFailureDetails } from "@fncts/test/data/GenFailureDetails";
import { isRender, RenderTag } from "@fncts/test/data/Render";
import { RenderParam } from "@fncts/test/data/RenderParam";
import { TestAnnotation } from "@fncts/test/data/TestAnnotation";
import { TestAnnotationMap } from "@fncts/test/data/TestAnnotationMap";
import { TestFailure } from "@fncts/test/data/TestFailure";
import { TestSuccess } from "@fncts/test/data/TestSuccess";
import { formatErrorStack, runTest, runTestIO } from "@fncts/test/vitest";
import * as V from "vitest";

const plainConfig     = { colors: false, showSourceSnippet: false } as const;
const plainShowConfig = resolveShowConfig({ colors: false });

function stripAnsi(s: string): string {
  return s.replace(/\u001b\[[0-9;]*m/g, "");
}

function render(result: TestResult, options?: TestRendererConfig): Promise<string> {
  return ConsoleRenderer.renderTestResult(result, { ...plainConfig, ...options }).unsafeRunPromise();
}

function renderDoc(doc: ShowDoc): string {
  return doc.render(plainShowConfig);
}

function renderMaybeDoc(doc: Maybe<ShowDoc>): string {
  return renderDoc(doc.getOrElse(ShowDoc.empty));
}

function collectFailures<A>(res: FreeBooleanAlgebra<A>): ReadonlyArray<A> {
  return res.failures.match(
    () => [],
    (fb) =>
      fb.fold<A, ReadonlyArray<A>>({
        Value: (v) => [v],
        And: (l, r) => [...l, ...r],
        Or: (l, r) => [...l, ...r],
        Not: (v) => v,
      }),
  );
}

function countAssertionFrames(result: TestResult): number {
  return collectFailures(result).reduce((total, d) => total + d.failureDetails.assertion.length, 0);
}

function virtualReadFile(files: Record<string, string>) {
  return (filePath: string) =>
    IO.succeedNow(Object.prototype.hasOwnProperty.call(files, filePath) ? Just(files[filePath]!) : Nothing<string>());
}

async function expectVitestFailure(run: () => Promise<unknown> | undefined): Promise<void> {
  let captured: unknown;
  try {
    await run();
  } catch (err) {
    captured = err;
  }

  V.expect(captured).toBeInstanceOf(Error);
  const err = captured as Error & Record<string, unknown>;
  V.expect(err.message).toContain("Expected:");
  V.expect(err.message).toContain("Actual:");
  V.expect("actual" in err).toBe(false);
  V.expect("expected" in err).toBe(false);
  V.expect(err.stack).toContain("renderer.test.ts:");
  V.expect(err.stack).not.toMatch(
    /packages[/\\]test[/\\](?:src|dist)[/\\](?:_(?:mjs|cjs)[/\\])?(?:vitest|api)\.(?:ts|mjs|cjs)/,
  );
}

function lastWinsAnnotation<V>(
  tag: Tag<V>,
  identifier: string,
  format?: AssertionAnnotation<V>["format"],
): AssertionAnnotation<V> {
  return new AssertionAnnotation(tag, identifier, (_, b) => b, format);
}

V.describe("test assertion renderer", () => {
  V.describe("traceability and SourceSnippet", () => {
    V.it("captures __tsplusTrace for pipeable assert and curried assert", () => {
      for (const result of [(1).assert(deepEqualTo(2)), assert(deepEqualTo(2))(1)]) {
        const loc = collectFailures(result)
          .map((d) => {
            const ordered = d.failureDetails.assertion.reverse;
            return ordered.isNonEmpty() ? ordered.head.sourceLocation : Nothing<TraceElement>();
          })
          .find((l) => l.isJust());

        V.expect(loc).toBeDefined();
        if (loc && loc.value._tag === "SourceLocation") {
          V.expect(loc.value.fileName).toContain("renderer.test.ts");
          V.expect(loc.value.lineNumber).toBeGreaterThan(0);
        }
      }
    });

    V.it("captures __tsplusTrace for assertIO", async () => {
      const res = await IO.succeed(1).assertIO(deepEqualTo(2)).unsafeRunPromise();
      V.expect(res.isFailure).toBe(true);
      const rendered = await render(res, { showSourceSnippet: true });
      V.expect(rendered).toContain("renderer.test.ts:");
      V.expect(rendered).toContain("Expected:");
      V.expect(rendered).toContain("Actual:");
    });

    V.it("discovers tsplus.config.json traceMap automatically from package cwd and repo root", async () => {
      const repoRoot = process.cwd().replace(/[/\\]packages[/\\]test$/, "");
      const fromPkg  = await resolveTracePath("(@fncts/test) test/renderer.test.ts", {
        cwd: `${repoRoot}/packages/test`,
      }).unsafeRunPromise();
      V.expect(fromPkg.getOrElse(undefined)).toBe(`${repoRoot}/packages/test/test/renderer.test.ts`);

      const otherPkg = await resolveTracePath("(@fncts/base) src/data/Maybe.ts", {
        cwd: `${repoRoot}/packages/test`,
      }).unsafeRunPromise();
      V.expect(otherPkg.getOrElse(undefined)).toBe(`${repoRoot}/packages/base/src/data/Maybe.ts`);

      const fromRoot = await resolveTracePath("(@fncts/test) test/renderer.test.ts", {
        cwd: repoRoot,
      }).unsafeRunPromise();
      V.expect(fromRoot.getOrElse(undefined)).toBe(`${repoRoot}/packages/test/test/renderer.test.ts`);
    });

    V.it("resolves arbitrary non-@fncts, non-packages traceMap rules", async () => {
      const customTraceMap = {
        "^(.*)/libs/([^/]*)/(.*)$": "(@acme/$2) $3",
        "^(.*)/src/(.*)$": "app:$2",
      };
      const r1 = await resolveTracePath("(@acme/ui) components/Button.ts", {
        cwd: "/workspace/libs/api",
        traceMap: customTraceMap,
      }).unsafeRunPromise();
      V.expect(r1.getOrElse(undefined)).toBe("/workspace/libs/ui/components/Button.ts");

      const r2 = await resolveTracePath("app:index.ts", {
        cwd: "/myapp/src",
        traceMap: customTraceMap,
      }).unsafeRunPromise();
      V.expect(r2.getOrElse(undefined)).toBe("/myapp/src/index.ts");

      const r3 = await resolveTracePath("app:util/math.ts", {
        cwd: "/myapp",
        traceMap: customTraceMap,
      }).unsafeRunPromise();
      V.expect(r3.getOrElse(undefined)).toBe("/myapp/src/util/math.ts");
    });

    V.it(
      "renders snippet with ±2 context lines, > marker, and ^ caret using custom traceMap and IO reader",
      async () => {
        const source   = ["line 1", "line 2", "const x = 1; // fail", "line 4", "line 5", "line 6"].join("\n");
        const loc      = TraceElement.SourceLocation("(@acme/core) test/fake.test.ts", 3, 11);
        const maybeDoc = await renderSourceLocation(loc, {
          cwd: "/repo/modules/core",
          traceMap: { "^(.*)/modules/([^/]*)/(.*)$": "(@acme/$2) $3" },
          readFile: virtualReadFile({ "/repo/modules/core/test/fake.test.ts": source }),
        }).unsafeRunPromise();
        V.expect(maybeDoc.isJust()).toBe(true);
        const output = renderMaybeDoc(maybeDoc);
        V.expect(output).toContain("(@acme/core) test/fake.test.ts:3:11");
        V.expect(output).toContain("1 | line 1");
        V.expect(output).toContain("2 | line 2");
        V.expect(output).toContain("> 3 | const x = 1; // fail");
        V.expect(output).toContain("^");
        V.expect(output).toContain("4 | line 4");
        V.expect(output).toContain("5 | line 5");
        V.expect(output).not.toContain("6 | line 6");
      },
    );

    V.it("renders snippet for plain absolute paths and handles missing files / out-of-range lines", async () => {
      const loc   = TraceElement.SourceLocation("/virtual/file.ts", 2, 3);
      const okDoc = await renderSourceLocation(loc, {
        readFile: () => IO.succeedNow(Just("a\nhello\nc")),
      }).unsafeRunPromise();
      const okOutput = renderMaybeDoc(okDoc);
      V.expect(okOutput).toContain("> 2 | hello");
      V.expect(okOutput).toContain("^");

      const missingDoc = await renderSourceLocation(loc, {
        readFile: () => IO.succeedNow(Nothing()),
      }).unsafeRunPromise();
      V.expect(renderMaybeDoc(missingDoc)).toBe("/virtual/file.ts:2:3");

      const oobLineDoc = await renderSourceLocation(TraceElement.SourceLocation("/virtual/file.ts", 99, 1), {
        readFile: () => IO.succeedNow(Just("only one line")),
      }).unsafeRunPromise();
      V.expect(renderMaybeDoc(oobLineDoc)).toBe("/virtual/file.ts:99:1");

      const oobColDoc = await renderSourceLocation(TraceElement.SourceLocation("/virtual/file.ts", 1, 99), {
        readFile: () => IO.succeedNow(Just("short")),
      }).unsafeRunPromise();
      const oobColOutput = renderMaybeDoc(oobColDoc);
      V.expect(oobColOutput).toContain("> 1 | short");
      V.expect(oobColOutput).not.toContain("^");

      const noLoc = await renderSourceLocation(TraceElement.NoLocation).unsafeRunPromise();
      V.expect(noLoc.isNothing()).toBe(true);
    });

    V.it("follows extensionless tsconfig extends (./base -> ./base.json)", async () => {
      const resolved = await resolveTracePath("code/a.ts", {
        cwd: "/app",
        readFile: virtualReadFile({
          "/app/tsconfig.json": JSON.stringify({ extends: "./base" }),
          "/app/base.json": JSON.stringify({ compilerOptions: { tsPlusConfig: "./plus.json" } }),
          "/app/plus.json": JSON.stringify({ traceMap: { "^(.*)/src/(.*)$": "code/$2" } }),
        }),
      }).unsafeRunPromise();
      V.expect(resolved.getOrElse(undefined)).toBe("/app/src/a.ts");
    });

    V.it("gives later entries precedence in tsconfig extends arrays", async () => {
      const resolved = await resolveTracePath("code/x.ts", {
        cwd: "/app",
        readFile: virtualReadFile({
          "/app/tsconfig.json": JSON.stringify({ extends: ["./a", "./b"] }),
          "/app/a.json": JSON.stringify({ compilerOptions: { tsPlusConfig: "./a-plus.json" } }),
          "/app/b.json": JSON.stringify({ compilerOptions: { tsPlusConfig: "./b-plus.json" } }),
          "/app/a-plus.json": JSON.stringify({ traceMap: { "^(.*)/from-a/(.*)$": "code/$2" } }),
          "/app/b-plus.json": JSON.stringify({ traceMap: { "^(.*)/from-b/(.*)$": "code/$2" } }),
        }),
      }).unsafeRunPromise();
      V.expect(resolved.getOrElse(undefined)).toBe("/app/from-b/x.ts");
    });

    V.it("follows extends inheritance in referenced tsconfigs", async () => {
      const resolved = await resolveTracePath("code/test.ts", {
        cwd: "/app",
        readFile: virtualReadFile({
          "/app/tsconfig.json": JSON.stringify({ references: [{ path: "./lib/tsconfig.json" }] }),
          "/app/lib/tsconfig.json": JSON.stringify({ extends: "./base" }),
          "/app/lib/base.json": JSON.stringify({ compilerOptions: { tsPlusConfig: "./plus.json" } }),
          "/app/lib/plus.json": JSON.stringify({ traceMap: { "^(.*)/lib/src/(.*)$": "code/$2" } }),
        }),
      }).unsafeRunPromise();
      V.expect(resolved.getOrElse(undefined)).toBe("/app/lib/src/test.ts");
    });

    V.it("allocates a fresh map on each execution of resolveSourceSnippets", async () => {
      const loc    = TraceElement.SourceLocation("/virtual/shared.ts", 1, 1);
      let version  = 1;
      const effect = resolveSourceSnippets([loc], {
        readFile: () => IO.succeedNow(Just(`const v = ${version};`)),
      });
      const first          = await effect.unsafeRunPromise();
      const firstRendered  = renderDoc(first.get(loc.show)!);
      version              = 2;
      const second         = await effect.unsafeRunPromise();
      const secondRendered = renderDoc(second.get(loc.show)!);
      const firstAfter     = renderDoc(first.get(loc.show)!);

      V.expect(first).not.toBe(second);
      V.expect(firstRendered).toContain("const v = 1;");
      V.expect(secondRendered).toContain("const v = 2;");
      V.expect(firstAfter).toBe(firstRendered);
    });
  });

  V.describe("nested chains, labels, and negation", () => {
    V.it("renders isJust(deepEqualTo(2)) on Just(1) outer-before-inner", async () => {
      const rendered = await render(Maybe.just(1).assert(isJust(deepEqualTo(2))));
      const outerIdx = rendered.indexOf("isJust");
      const expIdx   = rendered.indexOf("Expected:");
      const actIdx   = rendered.indexOf("Actual:");
      V.expect(outerIdx).toBeGreaterThanOrEqual(0);
      V.expect(expIdx).toBeGreaterThan(outerIdx);
      V.expect(actIdx).toBeGreaterThan(expIdx);
      V.expect(rendered).toContain("2");
      V.expect(rendered).toContain("1");
    });

    V.it("renders isJust(deepEqualTo(2)) on Nothing() without fabricated inner equality block", async () => {
      const rendered = await render(Maybe.nothing<number>().assert(isJust(deepEqualTo(2))));
      V.expect(rendered).toContain("Nothing");
      V.expect(rendered).not.toContain("Expected:");
    });

    V.it("renders labeled equality with both label and Expected/Actual blocks", async () => {
      const rendered = await render((1).assert(deepEqualTo(2).label("expected count")));
      V.expect(rendered).toContain("expected count");
      V.expect(rendered).toContain("Expected:");
      V.expect(rendered).toContain("Actual:");
      V.expect(rendered).toContain("2");
      V.expect(rendered).toContain("1");
    });

    V.it("renders negated equality with Expected not: and Actual:", async () => {
      const r1 = await render((2).assert(not(deepEqualTo(2))));
      const r2 = await render((2).assert(deepNotEqualTo(2)));
      for (const out of [r1, r2]) {
        V.expect(out).toContain("Expected not:");
        V.expect(out).toContain("Actual:");
        V.expect(out).toContain("2");
      }
    });

    V.it("renders composed negation and label in both orders without losing label or negation", async () => {
      const outerLabel = await render((2).assert(not(deepEqualTo(2)).label("count")));
      const innerLabel = await render((2).assert(not(deepEqualTo(2).label("count"))));
      for (const out of [outerLabel, innerLabel]) {
        V.expect(out).toContain("count");
        V.expect(out).toContain("Expected not:");
        V.expect(out).toContain("Actual:");
        V.expect(out).toContain("2");
      }
    });

    V.it("preserves expression context when wrapped with label", async () => {
      const withExpression: Assertion<number> = Assertion.direct("deepEqualTo", [RenderParam(2)], (actual) =>
        deepEqualTo<number>(2)
          .run(actual)
          .map((av) => av.withContext(Just("cart.count"), Nothing())),
      );
      const rendered = await render((1).assert(withExpression.label("count")));
      V.expect(rendered).toContain("Expression: cart.count");
      V.expect(rendered).toContain("Label: count");
    });

    V.it("renders standalone negated AssertionValue consistently and handles double negation", async () => {
      const cfg     = await resolveTestShowConfig(plainConfig).unsafeRunPromise();
      const [negAv] = collectFailures(not(deepEqualTo<number>(2)).run(2));
      V.expect(negAv).toBeDefined();
      V.expect(negAv!.result.value.isSuccess).toBe(false);
      const negOutput = show(negAv!, cfg);
      V.expect(negOutput).toContain("Expected not:");
      V.expect(negOutput).toContain("Actual:");

      const [labeledNegAv] = collectFailures(not(deepEqualTo<number>(2)).label("count").run(2));
      V.expect(labeledNegAv).toBeDefined();
      V.expect(labeledNegAv!.result.value.isSuccess).toBe(false);
      const labeledNegOutput = show(labeledNegAv!, cfg);
      V.expect(labeledNegOutput).toContain("Label: count");
      V.expect(labeledNegOutput).toContain("Expected not:");
      V.expect(labeledNegOutput).toContain("Actual:");

      const doubleNeg = await render((1).assert(not(not(deepEqualTo(2)))));
      V.expect(doubleNeg).toContain("Expected:");
      V.expect(doubleNeg).not.toContain("Expected not:");
      V.expect(doubleNeg).toContain("Actual:");
    });

    V.it("preserves inner negation and labels inside boolean combinators", async () => {
      const negBranch = await render((2).assert(not(deepEqualTo<number>(2)) && deepEqualTo<number>(2)));
      V.expect(negBranch).toContain("Expected not:");
      V.expect(negBranch).toContain("Actual:");

      const labeledBranch = await render((1).assert(deepEqualTo<number>(2).label("right") && deepEqualTo<number>(1)));
      V.expect(labeledBranch).toContain("right");
      V.expect(labeledBranch).toContain("Expected:");
      V.expect(labeledBranch).toContain("2");
      V.expect(labeledBranch).toContain("Actual:");
      V.expect(labeledBranch).toContain("1");

      const ambiguousBranches = await render(
        (1).assert(deepEqualTo<number>(2).label("left") && deepEqualTo<number>(2).label("right")),
      );
      const leftIdx  = ambiguousBranches.indexOf("Label: left");
      const rightIdx = ambiguousBranches.indexOf("Label: right");
      V.expect(leftIdx).toBeGreaterThanOrEqual(0);
      V.expect(rightIdx).toBeGreaterThan(leftIdx);
    });

    V.it("respects ShowConfig options when highlighting recursive assertion children", async () => {
      const rendered = await render(Maybe.just([10]).assert(isJust(deepEqualTo([20, 30, 40]))), {
        maxArrayLength: 1,
      });
      const lines      = rendered.split("\n");
      const headerLine = lines.find((line) => line.includes("isJust")) ?? "";
      V.expect(headerLine).toContain("isJust");
      V.expect(headerLine).toContain("... 2 more items");
      V.expect(headerLine).not.toContain("30");
      V.expect(headerLine).not.toContain("40");
      V.expect(rendered).toContain("\n  - Expected\n  + Actual");
      V.expect(rendered).toContain("- 20");
      V.expect(rendered).toContain("... 2 more items");
    });
  });

  V.describe("built-in formatters", () => {
    V.it("renders deepEqualTo, strictEqualTo, and equals", async () => {
      const rDeep   = await render({ a: 1 }.assert(deepEqualTo({ a: 2 })));
      const rStrict = await render("foo".assert(strictEqualTo("bar")));
      const rEq     = await render((1).assert(equals<number>(2, Eq.number)));
      V.expect(rDeep).toContain("- Expected\n+ Actual");
      V.expect(rDeep).toContain("- a: 2");
      V.expect(rDeep).toContain("+ a: 1");
      for (const out of [rStrict, rEq]) {
        V.expect(out).toContain("Expected:");
        V.expect(out).toContain("Actual:");
      }
    });

    V.it("renders &&, ||, and every combinators", async () => {
      const rAnd   = await render((1).assert(deepEqualTo<number>(1) && deepEqualTo<number>(2)));
      const rOr    = await render((1).assert(deepEqualTo<number>(2) || deepEqualTo<number>(3)));
      const rEvery = await render(Conc(1, 2, 3).assert(every(deepEqualTo(1))));
      V.expect(rAnd).toContain("&&");
      V.expect(rOr).toContain("||");
      V.expect(rEvery).toContain("every");
      V.expect(rEvery).toContain("Expected:");
      V.expect(rEvery).toContain("Actual:");
    });

    V.it("renders GenFailureDetails with 1-based iteration counts and shrinking info", async () => {
      const assertion     = deepEqualTo(0);
      const makeGenResult = (gen: GenFailureDetails) => {
        const av = new AssertionValue(
          LazyValue(() => assertion),
          gen.shrunkenInput,
          LazyValue(() => assertion.run(gen.shrunkenInput)),
        );
        return FreeBooleanAlgebra.failure(new FailureDetailsResult(new FailureDetails(Cons(av), Just(gen)), Just(gen)));
      };

      const singleNoShrink = await render(makeGenResult(new GenFailureDetails(5, 5, 0)));
      V.expect(singleNoShrink).toContain("Test failed after 1 iteration with input: 5");
      V.expect(singleNoShrink).not.toContain("Original input before shrinking was:");

      const multiWithShrink = await render(makeGenResult(new GenFailureDetails(42, 1, 1)));
      V.expect(multiWithShrink).toContain("Test failed after 2 iterations with input: 1");
      V.expect(multiWithShrink).toContain("Original input before shrinking was: 42");
    });
  });

  V.describe("non-Node runtime safety and ShowConfig propagation", () => {
    V.it("falls back safely when globalThis.process is undefined", async () => {
      const originalProcess = globalThis.process;
      try {
        (globalThis as { process: unknown }).process = undefined;
        const cfg = await resolveTestShowConfig().unsafeRunPromise();
        V.expect(cfg.colors).toBe(false);

        const loc = TraceElement.SourceLocation("(@fncts/test) test/renderer.test.ts", 10, 5);
        const doc = await renderSourceLocation(loc).unsafeRunPromise();
        V.expect(doc.getOrElse(ShowDoc.empty).render(cfg)).toBe("(@fncts/test) test/renderer.test.ts:10:5");

        const result = [1].assert(deepEqualTo([2]));
        const output = await ConsoleRenderer.renderTestResult(result).unsafeRunPromise();
        V.expect(output).toContain("- Expected\n+ Actual");
        V.expect(output).toContain("+ 1");
        V.expect(output).toBe(stripAnsi(output));
      } finally {
        (globalThis as { process: unknown }).process = originalProcess;
      }
    });

    V.it("propagates colors, breakLength, and depth into nested formatted values", async () => {
      const nested  = { a: { b: { c: { d: 1 } } } };
      const result  = nested.assert(deepEqualTo({ a: { b: { c: { d: 2 } } } }));
      const plain   = await render(result);
      const colored = await render(result, { colors: true });
      const shallow = await render(result, { depth: 1, breakLength: 20 });

      V.expect(plain).toContain("- Expected\n+ Actual");
      V.expect(plain).toContain("- d: 2");
      V.expect(plain).toBe(stripAnsi(plain));
      V.expect(colored).not.toBe(stripAnsi(colored));
      V.expect(shallow).toContain("[Object]");
    });
  });

  V.describe("equality diffs", () => {
    function marker(line: string) {
      return Pure.succeedNow(DiffResult.lines([{ _tag: "Add", line }]));
    }

    V.it("does not run the diff until the ShowComputation executes", () => {
      let calls  = 0;
      const diff = Diff.make<number>((expected, actual) => {
        calls++;
        return Diff.unknown.diff(expected, actual);
      });
      const computation = formatEqualityAssertion(1, 2, false, diff);
      V.expect(calls).toBe(0);
      const env = Environment.empty.add(plainShowConfig, ShowConfigTag);
      const run = () => renderDoc(computation.provideEnvironment(env).unsafeRunStateResult(initialShowState));
      V.expect(run()).toContain("Expected:");
      V.expect(calls).toBe(1);
      V.expect(run()).toContain("Actual:");
      V.expect(calls).toBe(2);
    });

    V.it("uses metadata rather than assertion names", async () => {
      const custom = Assertion.equality("matchesSnapshot", { a: 2 }, (x) => x.a === 2);
      V.expect(await render({ a: 1 }.assert(custom))).toContain("- a: 2");
      const generic = Assertion.make<number>("deepEqualTo", [RenderParam(2)], () => false);
      V.expect(await render((1).assert(generic))).toContain("did not satisfy deepEqualTo(2)");
    });

    V.it("prefers explicit diffs over Symbol.diff and structural comparison", async () => {
      const value = (id: number) => ({
        id,
        [Symbol.diff]() {
          return marker("protocol");
        },
      });
      const expected = value(1);
      const actual   = value(2);
      const explicit = Diff.make<typeof expected>(() => marker("explicit"));
      const eq       = Eq<typeof expected>({ equals: (a) => (b) => a.id === b.id });
      V.expect(await render(actual.assert(deepEqualTo(expected)))).toContain("+ protocol");
      for (const assertion of [deepEqualTo(expected, explicit), equals(expected, eq, explicit)]) {
        const output = await render(actual.assert(assertion));
        V.expect(output).toContain("+ explicit");
        V.expect(output).not.toContain("protocol");
      }
    });

    V.it("diffs formatted values without doubling backslashes", async () => {
      class Path {
        constructor(readonly name: string) {}
        [showableSymbol]() {
          return Pure.succeedNow(ShowDoc.lines([ShowDoc.text("path"), ShowDoc.text(`C:\\${this.name}`)]));
        }
      }
      const text = await render(new Path("b").assert(strictEqualTo(new Path("a"))));
      V.expect(text).toContain("- C:\\a");
      V.expect(text).toContain("+ C:\\b");
      const dates = await render(new Date(1).assert(strictEqualTo(new Date(0))));
      V.expect(dates).toContain("- Expected\n+ Actual");
      V.expect(dates).toContain(".001Z");
    });

    V.it("keeps short strings compact, even with a custom Lines diff", async () => {
      for (const n of [79, 80, 81, 101]) {
        const prefix = "x".repeat(n - 1);
        const output = await render(`${prefix}b`.assert(deepEqualTo(`${prefix}a`)));
        if (n <= 80) {
          V.expect(output).toContain("Expected:");
          V.expect(output).toContain("Actual:");
        } else {
          V.expect(output).toContain(`- ${prefix}a`);
          V.expect(output).toContain(`+ ${prefix}b`);
        }
      }
      const diff   = Diff.make<string>(() => marker("custom"));
      const output = await render("bar".assert(deepEqualTo("foo", diff)));
      V.expect(output).toContain("Expected:");
      V.expect(output).not.toContain("+ custom");
    });

    V.it("prioritizes changes when display limits hide them", async () => {
      const output = await render([0, 2].assert(deepEqualTo([0, 1])), { maxArrayLength: 1 });
      V.expect(output).toContain("- 1");
      V.expect(output).toContain("+ 2");
      V.expect(output).not.toContain("same text");
      const lines = "a\nb\nc\nd\ne".assert(deepEqualTo("a\nb\nc\nd\nf"));
      V.expect(await render(lines, { diffContextLines: 1 })).toContain("3 unchanged lines");
      V.expect(await render(lines, { diffContextLines: 0 })).toContain("4 unchanged lines");
    });

    V.it("distinguishes identical displays from a diff reporting no changes", async () => {
      const same = await render({ a: 1 }.assert(strictEqualTo({ a: 1 })));
      V.expect(same).toContain("Both values display the same text.");
      const identical = Diff.make<string>((a) => Pure.succeedNow(DiffResult.identical(a)));
      const keep      = Diff.make<{ a: number }>(() =>
        Pure.succeedNow(
          DiffResult.record(undefined, "{", "}", [{ key: "a", keyKind: "property", op: { _tag: "Keep", value: 1 } }]),
        ),
      );
      for (const result of [
        "foo".assert(deepEqualTo("FOO", identical)),
        { a: 2 }.assert(deepEqualTo({ a: 1 }, keep)),
      ]) {
        const output = await render(result);
        V.expect(output).toContain("The diff reported no differences, but the assertion failed.");
        V.expect(output).not.toContain("same text");
      }
    });

    V.it("skips diff computation for disabled and negated equality", async () => {
      const diff = Diff.make<number[]>(() => {
        throw new Error("unexpected diff");
      });
      const assertion = deepEqualTo([1], diff);
      const disabled  = await render([2].assert(assertion), { showDiff: false });
      V.expect(disabled).toContain("Expected:");
      V.expect(disabled).toContain("Actual:");
      V.expect(await render([1].assert(not(assertion)))).toContain("Expected not:");
    });

    V.it("preserves equality metadata through identically rendered wrappers", async () => {
      let assertion = Assertion.equality<number>("same", 2, (n) => n === 2);
      for (let i = 0; i < 3; i++) {
        assertion = Assertion.rec<number, number>("same", [RenderParam(2)], assertion, (n) => Just(n));
      }
      const output = await render(traverseResult(1, assertion.run(1), assertion));
      V.expect(output).toContain("Expected:");
      V.expect(output).toContain("Actual:");
    });

    V.it("indents structured diffs under recursive and boolean assertions", async () => {
      const eq     = deepEqualTo<{ a: number }>({ a: 2 });
      const actual = { a: 1 };
      for (const result of [
        Maybe.just(actual).assert(isJust(eq.label("value"))),
        [actual].assert(every(eq)),
        actual.assert(eq && eq),
        actual.assert(eq || eq),
      ]) {
        const output = await render(result);
        V.expect(output).toMatch(/\n  +- Expected\n {2}\+ Actual/);
        V.expect(output).toContain("+ a: 1");
      }
    });
  });

  V.describe("custom assertion extensibility", () => {
    V.it("supports makeAssertionFormatter with context via config and registry", async () => {
      const matchesRegex = (regex: RegExp): Assertion<string> =>
        Assertion.make("matchesRegex", [RenderParam(regex)], (s) => regex.test(s));

      const customFormatter = makeAssertionFormatter("matchesRegex", (av, ctx) =>
        Pure.succeedNow(
          ShowDoc.text(
            `CUSTOM[${ctx.isNegated ? "negated" : "positive"}]: ${String(av.value)} failed ${av.assertion.value.rendered}`,
          ),
        ),
      );

      const result     = "abc".assert(matchesRegex(/^\d+$/));
      const fromConfig = await render(result, { formatters: [customFormatter] });
      V.expect(fromConfig).toContain("CUSTOM[positive]: abc failed matchesRegex(/^\\d+$/");

      registerAssertionFormatter(customFormatter);
      try {
        const fromRegistry = await render(result);
        V.expect(fromRegistry).toContain("CUSTOM[positive]: abc failed matchesRegex(/^\\d+$/");
      } finally {
        unregisterAssertionFormatter(customFormatter);
      }
    });

    V.it("lets custom Render formatters customize generic assertion rendering", async () => {
      const customRenderFormatter = makeFormatter("custom:render", isRender, (r) =>
        Pure.succeedNow(ShowDoc.text(r._tag === RenderTag.Function ? `<CUSTOM:${r.name}>` : `<INFIX:${r.op}>`)),
      );
      const customAssertion = Assertion.make("alwaysFalse", [], () => false);
      const output          = await render("x".assert(customAssertion), { formatters: [customRenderFormatter] });
      V.expect(output).toContain("<CUSTOM:alwaysFalse>");
    });

    V.it("preserves full assertion chain in renderAssertionFailureDetails", async () => {
      const result  = Maybe.just(1).assert(isJust(deepEqualTo(2)));
      const [first] = collectFailures(result);
      const chain   = first?.failureDetails.assertion;
      V.expect(chain).toBeDefined();
      const doc    = await renderAssertionFailureDetails(chain!, plainConfig).unsafeRunPromise();
      const output = renderDoc(doc);
      V.expect(output).toContain("isJust");
      V.expect(output).toContain("Expected:");
      V.expect(output).toContain("Actual:");
    });
  });

  V.describe("vitest integration and standalone reporter", () => {
    V.it("rejects in runTest and runTestIO with rendered message, no actual/expected, and filtered stack", async () => {
      await expectVitestFailure(() => runTest(() => (1).assert(deepEqualTo(2))));
      await expectVitestFailure(() => runTestIO(() => IO.succeed(1).assertIO(deepEqualTo(2))));
    });

    V.it("filters source and packed internal frames and prepends synthesized SourceLocation frame", () => {
      const original = [
        "Error: boom",
        "    at runTest (/repo/packages/test/src/vitest.ts:80:13)",
        "    at assert (/repo/packages/test/src/api.ts:60:12)",
        "    at runTestIO (/repo/packages/test/dist/_mjs/vitest.mjs:92:15)",
        "    at assert (/repo/packages/test/dist/_cjs/api.cjs:44:10)",
        "    at Object.fn (@fncts/test/vitest:10:5)",
        "    at userHelper (/repo/packages/app/test/app.test.ts:12:3)",
      ].join("\n");
      const loc       = TraceElement.SourceLocation("(@acme/app) test/app.test.ts", 42, 7);
      const formatted = formatErrorStack(
        original,
        loc._tag === "SourceLocation" ? loc : undefined,
        "/repo/packages/app/test/app.test.ts",
      );
      V.expect(formatted).toBeDefined();
      V.expect(formatted).toContain("    at /repo/packages/app/test/app.test.ts:42:7");
      V.expect(formatted).toContain("userHelper (/repo/packages/app/test/app.test.ts:12:3)");
      V.expect(formatted).not.toContain("packages/test/src/vitest.ts");
      V.expect(formatted).not.toContain("packages/test/src/api.ts");
      V.expect(formatted).not.toContain("packages/test/dist/_mjs/vitest.mjs");
      V.expect(formatted).not.toContain("packages/test/dist/_cjs/api.cjs");
      V.expect(formatted).not.toContain("@fncts/test/vitest");
    });

    V.it("keeps original stack when no SourceLocation exists and filtering drops all frames", async () => {
      const onlyInternal = [
        "Error: boom",
        "    at runTest (/repo/packages/test/src/vitest.ts:80:13)",
        "    at runTestIO (/repo/packages/test/dist/_mjs/vitest.mjs:92:15)",
      ].join("\n");
      V.expect(formatErrorStack(onlyInternal, undefined)).toBe(onlyInternal);

      const noLocResult = traverseResult(1, deepEqualTo(2).run(1), deepEqualTo(2), TraceElement.NoLocation);
      const rendered    = await render(noLocResult);
      V.expect(rendered).toContain("Expected:");
      V.expect(rendered).toContain("Actual:");
    });

    V.it("renders ExecutedSpec with passing, failing, and ignored tests and builds Summary", async () => {
      const tagged = TestAnnotationMap.empty.annotate(TestAnnotation.Tagged, HashSet.empty<string>().add("smoke"));
      const spec   = ExecutedSpec.labeled(
        ExecutedSpec.multiple(
          Conc(
            ExecutedSpec.labeled(
              ExecutedSpec.test(Either.right(TestSuccess.Succeeded(FreeBooleanAlgebra.success(undefined))), tagged),
              "passing test",
            ),
            ExecutedSpec.labeled(
              ExecutedSpec.test(Either.left(TestFailure.assertion((1).assert(deepEqualTo(2)))), tagged),
              "failing test",
            ),
            ExecutedSpec.labeled(ExecutedSpec.test(Either.right(TestSuccess.Ignored), tagged), "ignored test"),
          ),
        ),
        "sample suite",
      );

      const executionResults = await DefaultTestReporter.render(spec).unsafeRunPromise();
      const rendered         = (
        await ConsoleRenderer.render(executionResults, TestAnnotationRenderer.Default, {
          colors: false,
          showSourceSnippet: false,
        }).unsafeRunPromise()
      ).join("\n");
      const summary = await SummaryBuilder.buildSummary(spec).unsafeRunPromise();

      V.expect(rendered).toContain("passing test");
      V.expect(rendered).toContain("failing test");
      V.expect(rendered).toContain("ignored test");
      V.expect(rendered).toContain("Expected:");
      V.expect(rendered).toContain("Actual:");
      V.expect(rendered).toContain("tagged");
      V.expect(summary.success).toBe(1);
      V.expect(summary.fail).toBe(1);
      V.expect(summary.ignore).toBe(1);
    });
  });

  V.describe("assertion annotations", () => {
    V.describe("AssertionAnnotationMap semantics and public types", () => {
      V.it("supports empty, get, immutable annotate, replacement precedence, and ordered combine", () => {
        const joinTag  = Tag<string>();
        const joinKey  = new AssertionAnnotation(joinTag, "join", (a, b) => `${a},${b}`);
        const otherKey = lastWinsAnnotation(Tag<number>(), "other");

        V.expect(AssertionAnnotationMap.empty.get(joinKey).isNothing()).toBe(true);

        const m1 = AssertionAnnotationMap.empty.annotate(joinKey, "a");
        V.expect(AssertionAnnotationMap.empty.get(joinKey).isNothing()).toBe(true);
        V.expect(m1.get(joinKey).getOrElse(undefined)).toBe("a");
        V.expect(m1.order).toEqual([joinKey]);

        const m2 = m1.annotate(otherKey, 1);
        V.expect(m2.order).toEqual([joinKey, otherKey]);

        const m3 = m2.annotate(joinKey, "b");
        V.expect(m2.get(joinKey).getOrElse(undefined)).toBe("a");
        V.expect(m2.order).toEqual([joinKey, otherKey]);
        V.expect(m3.get(joinKey).getOrElse(undefined)).toBe("a,b");
        V.expect(m3.order).toEqual([otherKey, joinKey]);

        const right    = AssertionAnnotationMap.empty.annotate(joinKey, "b");
        const combined = m1.combine(right);
        V.expect(combined.get(joinKey).getOrElse(undefined)).toBe("a,b");
        V.expect(combined.order).toEqual([joinKey]);

        const leftOrder  = AssertionAnnotationMap.empty.annotate(joinKey, "x").annotate(otherKey, 1);
        const rightOrder = AssertionAnnotationMap.empty.annotate(otherKey, 2).annotate(joinKey, "y");
        const merged     = leftOrder.combine(rightOrder);
        V.expect(merged.order).toEqual([otherKey, joinKey]);
        V.expect(merged.get(otherKey).getOrElse(undefined)).toBe(2);
        V.expect(merged.get(joinKey).getOrElse(undefined)).toBe("x,y");

        // Built-in keys keep the incoming value.
        const dummy  = deepEqualTo<number>(1);
        const labels = AssertionAnnotationMap.empty
          .annotate(AssertionAnnotation.Label, { inner: dummy, label: "first" })
          .annotate(AssertionAnnotation.Label, { inner: dummy, label: "second" });
        V.expect(
          labels
            .get(AssertionAnnotation.Label)
            .map((l) => l.label)
            .getOrElse(undefined),
        ).toBe("second");

        const eqCombined = AssertionAnnotationMap.empty
          .annotate(AssertionAnnotation.Equality, { expected: 1 })
          .combine(AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Equality, { expected: 2 }));
        V.expect(
          eqCombined
            .get(AssertionAnnotation.Equality)
            .map((e) => e.expected)
            .getOrElse(undefined),
        ).toBe(2);
      });

      V.it("compares maps by size, ordered keys, and values under strict and deep equality", () => {
        const sharedTag = Tag<string>();
        const keyA      = lastWinsAnnotation(sharedTag, "FF");
        const keyB      = lastWinsAnnotation(sharedTag, "aA");

        V.expect(Hashable.unknown(keyA)).toBe(Hashable.unknown(keyB));
        V.expect(Equatable.strictEquals(keyA, keyB)).toBe(false);

        const ab1     = AssertionAnnotationMap.empty.annotate(keyA, "1").annotate(keyB, "2");
        const ab2     = AssertionAnnotationMap.empty.annotate(keyA, "1").annotate(keyB, "2");
        const bab     = AssertionAnnotationMap.empty.annotate(keyB, "0").annotate(keyA, "1").annotate(keyB, "2");
        const ba      = AssertionAnnotationMap.empty.annotate(keyB, "2").annotate(keyA, "1");
        const onlyA   = AssertionAnnotationMap.empty.annotate(keyA, "1");
        const diffVal = AssertionAnnotationMap.empty.annotate(keyA, "1").annotate(keyB, "9");

        for (const equals of [Equatable.strictEquals, Equatable.deepEquals]) {
          V.expect(equals(ab1, ab2)).toBe(true);
          V.expect(equals(ab1, bab)).toBe(true);
          V.expect(equals(ab1, ba)).toBe(false);
          V.expect(equals(ab1, onlyA)).toBe(false);
          V.expect(equals(ab1, diffVal)).toBe(false);
        }
      });

      V.it("exposes runtime modules and preserves exact Assertion / AssertionIO types", () => {
        V.expect(AssertionAnnotation.Equality).toBeDefined();
        V.expect(AssertionAnnotation.Negation).toBeDefined();
        V.expect(AssertionAnnotation.Label).toBeDefined();
        V.expect(AssertionAnnotation.Combinator).toBeDefined();
        V.expect(AssertionAnnotation.Format).toBeDefined();
        V.expect(AssertionAnnotationMap.empty).toBeInstanceOf(AssertionAnnotationMap);

        const strKey = lastWinsAnnotation(Tag<string>(), "typeCheck");

        const syncAssertion: Assertion<number> = deepEqualTo<number>(2).annotate(strKey, "ok");
        V.expect(syncAssertion.run(2).isSuccess).toBe(true);
        V.expect(syncAssertion.annotations.get(strKey).getOrElse(undefined)).toBe("ok");

        const ioBase: AssertionIO<number> = AssertionIO.direct("ioCheck", [], (actual) =>
          IO.succeedNow(deepEqualTo<number>(2).run(actual)),
        );
        const ioAssertion: AssertionIO<number> = ioBase.annotate(strKey, "ok");
        V.expect(ioAssertion.annotations.get(strKey).getOrElse(undefined)).toBe("ok");

        // Compile-time checks only (unrewritten invalid calls must not execute at runtime).
        const _typeChecks = () => {
          // @ts-expect-error Assertion<number> does not accept a number for a string annotation key
          deepEqualTo<number>(2).annotate(strKey, 123);
          // @ts-expect-error AssertionIO<number> does not accept a number for a string annotation key
          ioBase.annotate(strKey, 123);
          // @ts-expect-error AssertionIO<number>.annotate returns AssertionIO<number>, not Assertion<number>
          const _notSync: Assertion<number> = ioAssertion;
          void _notSync;
        };
        void _typeChecks;
      });
    });

    V.describe("propagation, laziness, and execution count", () => {
      const noteKey = lastWinsAnnotation(Tag<string>(), "note");

      V.it("preserves expression and sourceLocation when annotating", () => {
        const loc = TraceElement.SourceLocation("(@fncts/test) test/renderer.test.ts", 42, 7);
        const withCtx: Assertion<number> = Assertion.direct<number>("deepEqualTo", [RenderParam(2)], (actual) =>
          deepEqualTo<number>(2)
            .run(actual)
            .map((av) => av.withContext(Just("items.length"), Just(loc))),
        ).annotate(noteKey, "ctx");

        const [av] = collectFailures(withCtx.run(1));
        V.expect(av).toBeDefined();
        V.expect(av!.expression.getOrElse(undefined)).toBe("items.length");
        V.expect(av!.sourceLocation.getOrElse(undefined)).toEqual(loc);
      });

      V.it("does not force deferred AssertionValue.result during .test(...)", () => {
        let forced = 0;
        const lazyAssertion: LazyValue<Assertion<number>> = LazyValue(() =>
          Assertion.direct("lazy", [], (actual) => {
            const av = new AssertionValue(
              lazyAssertion,
              actual,
              LazyValue(() => {
                forced++;
                throw new Error("result was forced prematurely");
              }),
            );
            return FreeBooleanAlgebra.failure(av);
          }),
        );
        const annotated = lazyAssertion.value.annotate(noteKey, "meta");
        V.expect(annotated.test(1)).toBe(false);
        V.expect(forced).toBe(0);
      });

      V.it("preserves inner equality output for labeled isJust with a non-formatting annotation", async () => {
        const assertion = isJust(deepEqualTo(2)).label("count").annotate(noteKey, "info");
        const rendered  = await render(Maybe.just(1).assert(assertion));
        V.expect(rendered).toContain("Label: count");
        V.expect(rendered).toContain("Expected:");
        V.expect(rendered).toContain("Actual:");
        V.expect(rendered).toContain("2");
        V.expect(rendered).toContain("1");
      });

      V.it("does not duplicate frames for annotated recursive asFailure and asSuccess paths", () => {
        const annotatedIsJust = isJust(deepEqualTo<number>(2)).annotate(noteKey, "rec-fail");
        V.expect(countAssertionFrames(Maybe.nothing<number>().assert(annotatedIsJust))).toBe(1);

        const annotatedEvery = every(deepEqualTo<number>(2)).annotate(noteKey, "rec-success");
        V.expect(([] as ReadonlyArray<number>).assert(annotatedEvery).isSuccess).toBe(true);

        V.expect(countAssertionFrames(([] as ReadonlyArray<number>).assert(not(annotatedEvery)))).toBe(2);
      });

      V.it("executes a failing labeled annotated AssertionIO exactly once", async () => {
        let executions  = 0;
        const customKey = lastWinsAnnotation(Tag<string>(), "ioCustom", (value, av) =>
          Just(Pure.succeedNow(ShowDoc.text(`IO_CUSTOM(${value}): ${String(av.value)}`))),
        );
        const ioAssert: AssertionIO<number> = AssertionIO.direct<number>("eqTwo", [RenderParam(2)], (actual) =>
          IO.succeed(() => {
            executions++;
            return deepEqualTo<number>(2).run(actual);
          }),
        )
          .label("io-label")
          .annotate(customKey, "once");

        const result   = await IO.succeed(1).assertIO(ioAssert).unsafeRunPromise();
        const rendered = await render(result);

        V.expect(executions).toBe(1);
        V.expect(result.isFailure).toBe(true);
        V.expect(rendered).toContain("IO_CUSTOM(once): 1");
      });
    });

    V.describe("annotation formatter dispatch and diffOptions", () => {
      V.it("overrides deepEqualTo with AssertionAnnotation.Format", async () => {
        const assertion = deepEqualTo<number>(2).annotate(AssertionAnnotation.Format, (av, ctx) =>
          Just(Pure.succeedNow(ShowDoc.text(`FMT(${ctx.isNegated ? "not" : "eq"}): ${String(av.value)}`))),
        );
        const rendered = await render((1).assert(assertion));
        V.expect(rendered).toContain("FMT(eq): 1");
        V.expect(rendered).not.toContain("Expected:");
        V.expect(rendered).not.toContain("Actual:");
      });

      V.it("renders custom annotation formatter standalone and inside isJust, not, and label", async () => {
        const customKey = lastWinsAnnotation(Tag<string>(), "customFmt", (value, av, ctx) =>
          Just(Pure.succeedNow(ShowDoc.text(`${value}[neg=${ctx.isNegated}]: ${String(av.value)}`))),
        );
        const base = deepEqualTo<number>(2).annotate(customKey, "MSG");

        const standalone = await render((1).assert(base));
        V.expect(standalone).toContain("MSG[neg=false]: 1");

        const insideJust = await render(Maybe.just(1).assert(isJust(base)));
        V.expect(insideJust).toContain("isJust");
        V.expect(insideJust).toContain("MSG[neg=false]: 1");

        const insideNot = await render((2).assert(not(base)));
        V.expect(insideNot).toContain("MSG[neg=true]: 2");

        const insideLabel = await render((1).assert(base.label("wrapped")));
        V.expect(insideLabel).toContain("Label: wrapped");
        V.expect(insideLabel).toContain("MSG[neg=false]: 1");
      });

      V.it(
        "dispatches newest-first, skips non-formatting keys, stops at first Just, and falls back on Nothing",
        async () => {
          const calls: Array<string> = [];
          const fmtA                 = lastWinsAnnotation(Tag<string>(), "fmtA", (v) => {
            calls.push(`A:${v}`);
            return Just(Pure.succeedNow(ShowDoc.text(`A:${v}`)));
          });
          const fmtB = lastWinsAnnotation(Tag<string>(), "fmtB", (v) => {
            calls.push(`B:${v}`);
            return Just(Pure.succeedNow(ShowDoc.text(`B:${v}`)));
          });
          const plainKey   = lastWinsAnnotation(Tag<string>(), "plain");
          const declineKey = lastWinsAnnotation(Tag<string>(), "decline", () => {
            calls.push("decline");
            return Nothing();
          });

          const ab    = deepEqualTo<number>(2).annotate(fmtA, "1").annotate(fmtB, "2").annotate(plainKey, "skip");
          const outAB = await render((1).assert(ab));
          V.expect(outAB).toContain("B:2");
          V.expect(calls).toEqual(["B:2"]);

          calls.length = 0;
          const aba    = ab.annotate(fmtA, "3");
          const outABA = await render((1).assert(aba));
          V.expect(outABA).toContain("A:3");
          V.expect(calls).toEqual(["A:3"]);

          // Nothing() falls back to earlier key (Equality).
          calls.length     = 0;
          const declinedEq = deepEqualTo<number>(2).annotate(declineKey, "x");
          const outEq      = await render((1).assert(declinedEq));
          V.expect(calls).toEqual(["decline"]);
          V.expect(outEq).toContain("Expected:");
          V.expect(outEq).toContain("Actual:");

          // Nothing() falls back to recursive rendering.
          calls.length      = 0;
          const declinedRec = isJust(deepEqualTo<number>(2)).annotate(declineKey, "x");
          const outRec      = await render(Maybe.just(1).assert(declinedRec));
          V.expect(calls).toEqual(["decline"]);
          V.expect(outRec).toContain("isJust");
          V.expect(outRec).toContain("Expected:");

          // Nothing() falls back to generic rendering.
          calls.length      = 0;
          const declinedGen = Assertion.make<number>("customPred", [RenderParam(2)], () => false).annotate(
            declineKey,
            "x",
          );
          const outGen = await render((1).assert(declinedGen));
          V.expect(calls).toEqual(["decline"]);
          V.expect(outGen).toContain("did not satisfy customPred(2)");
        },
      );

      V.it(
        "passes diffOptions into annotation formatters for both FailureDetails and standalone AssertionValue",
        async () => {
          const seen: Array<{ readonly showDiff?: boolean; readonly diffContextLines?: number }> = [];
          const spyKey = lastWinsAnnotation(Tag<boolean>(), "spyDiff", (_v, _av, ctx) => {
            if (ctx.diffOptions) {
              seen.push(ctx.diffOptions);
            }
            return Nothing();
          });
          const assertion = deepEqualTo([1]).annotate(spyKey, true);

          const viaDetails = await render([2].assert(assertion), { showDiff: false, diffContextLines: 3 });
          V.expect(viaDetails).toContain("Expected:");
          V.expect(viaDetails).toContain("Actual:");
          V.expect(seen).toEqual([{ showDiff: false, diffContextLines: 3 }]);

          seen.length = 0;
          const [av]  = collectFailures(assertion.run([2]));
          const cfg   = await resolveTestShowConfig({
            ...plainConfig,
            showDiff: false,
            diffContextLines: 1,
          }).unsafeRunPromise();
          const viaStandalone = show(av!, cfg);
          V.expect(viaStandalone).toContain("Expected:");
          V.expect(viaStandalone).toContain("Actual:");
          V.expect(seen).toEqual([{ showDiff: false, diffContextLines: 1 }]);
        },
      );

      V.it("matches label and negation inner assertions by identity rather than rendered text", async () => {
        const child      = deepEqualTo<number>(2);
        const forwarding = Assertion.direct<number>("deepEqualTo", [RenderParam(2)], (actual) =>
          child.run(actual),
        ).annotate(AssertionAnnotation.Format, (av, ctx) =>
          Just(Pure.succeedNow(ShowDoc.text(`FORWARDING[neg=${ctx.isNegated}]: ${String(av.value)}`))),
        );

        const standalone = await render((1).assert(forwarding));
        V.expect(standalone).toContain("FORWARDING[neg=false]: 1");
        V.expect(standalone).not.toContain("Expected:");

        const labeled = await render((1).assert(forwarding.label("x")));
        V.expect(labeled).toContain("Label: x");
        V.expect(labeled).toContain("FORWARDING[neg=false]: 1");
        V.expect(labeled).not.toContain("Expected:");

        const negated = await render((2).assert(not(forwarding)));
        V.expect(negated).toContain("FORWARDING[neg=true]: 2");
        V.expect(negated).not.toContain("Expected not:");
      });
    });
  });
});
