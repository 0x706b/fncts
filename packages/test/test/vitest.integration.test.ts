import type {} from "@fncts/test/global";
import type { TaskMeta, TestContext } from "vitest";

import { strictEqualTo } from "@fncts/test/control/Assertion";
import { TestClock } from "@fncts/test/control/TestClock";
import { it, suite } from "@fncts/test/vitest";
import path from "node:path";
import { afterAll, expect, onTestFinished } from "vitest";
import { startVitest } from "vitest/node";

interface CustomService {
  readonly value: number;
}
const CustomServiceTag = Tag<CustomService>();

suite("vitest wrapper ordinary registration", () => {
  let plainConstructed  = 0;
  let ioConstructed     = 0;
  let scopedConstructed = 0;

  it("accepts direct lazy assertion", (1).assert(strictEqualTo(1)));

  it("accepts options-first lazy assertion", { timeout: 5_000 }, (2).assert(strictEqualTo(2)));

  it("defers plain body execution", () => {
    plainConstructed += 1;
    return plainConstructed.assert(strictEqualTo(1));
  });

  it("awaits returned Promise<void>", async () => {
    let settled = false;
    await Promise.resolve().then(() => {
      settled = true;
    });
    if (!settled) {
      throw new Error("promise did not settle");
    }
  });

  it.io("accepts direct lazy IO expression", IO.succeed(1).assertIO(strictEqualTo(1)));

  it.io("accepts options-first lazy IO expression", { timeout: 5_000 }, IO.succeed(2).assertIO(strictEqualTo(2)));

  it.io("defers IO body construction until execution", () => {
    ioConstructed += 1;
    return IO.succeed(ioConstructed).assertIO(strictEqualTo(1));
  });

  it.io.scoped("accepts direct lazy scoped IO expression", IO.succeed(1).assertIO(strictEqualTo(1)));

  it.io.scoped(
    "accepts options-first lazy scoped IO expression",
    { timeout: 5_000 },
    IO.succeed(2).assertIO(strictEqualTo(2)),
  );

  it.io.scoped("defers scoped IO body construction until execution", () => {
    scopedConstructed += 1;
    return IO.acquireRelease(IO.succeed(scopedConstructed), () => IO.unit).flatMap((n) =>
      IO.succeed(n).assertIO(strictEqualTo(1)),
    );
  });

  const plainAfterRegister  = plainConstructed;
  const ioAfterRegister     = ioConstructed;
  const scopedAfterRegister = scopedConstructed;

  it("bodies did not run during registration", () => {
    return (
      plainAfterRegister.assert(strictEqualTo(0)) &&
      ioAfterRegister.assert(strictEqualTo(0)) &&
      scopedAfterRegister.assert(strictEqualTo(0))
    );
  });

  it("ordinary plain body receives zero arguments", function (this: unknown, value = 42) {
    return arguments.length.assert(strictEqualTo(0)) && value.assert(strictEqualTo(42));
  });

  it.io("ordinary IO body receives zero arguments", function (this: unknown, value = 42) {
    return arguments.length.assert(strictEqualTo(0)) && value.assert(strictEqualTo(42))
      ? IO.succeed(1).assertIO(strictEqualTo(1))
      : IO.succeed(1).assertIO(strictEqualTo(2));
  });

  it.io.scoped("ordinary scoped IO body receives zero arguments", function (this: unknown, value = 42) {
    return arguments.length.assert(strictEqualTo(0)) && value.assert(strictEqualTo(42))
      ? IO.succeed(1).assertIO(strictEqualTo(1))
      : IO.succeed(1).assertIO(strictEqualTo(2));
  });
});

suite("vitest wrapper modifiers", () => {
  let skippedRuns = 0;
  let todoRuns    = 0;

  it.skip("plain skipped", () => {
    skippedRuns += 1;
    return (1).assert(strictEqualTo(2));
  });
  it.io.skip("io skipped", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.scoped.skip("scoped skipped", () => {
    skippedRuns += 1;
    return IO.acquireRelease(IO.succeed(1), () => IO.unit).flatMap((n) => IO.succeed(n).assertIO(strictEqualTo(2)));
  });

  const todoMeta = { group: "todo" } as TaskMeta;

  it.todo("plain todo name");
  it.todo("plain todo opts", { meta: todoMeta });
  it.todo("plain todo body", () => {
    todoRuns += 1;
  });
  it.todo("plain todo both", { meta: todoMeta }, () => {
    todoRuns += 1;
  });

  it.io.todo("io todo name");
  it.io.todo("io todo opts", { meta: todoMeta });
  it.io.todo("io todo body", () => {
    todoRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.todo("io todo both", { meta: todoMeta }, () => {
    todoRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });

  it.io.scoped.todo("scoped todo name");
  it.io.scoped.todo("scoped todo opts", { meta: todoMeta });
  it.io.scoped.todo("scoped todo body", () => {
    todoRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.scoped.todo("scoped todo both", { meta: todoMeta }, () => {
    todoRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });

  it.skipIf(true)("plain skipIf true", () => {
    skippedRuns += 1;
  });
  it.runIf(false)("plain runIf false", () => {
    skippedRuns += 1;
  });

  it.io.skipIf(true)("io skipIf true", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.runIf(false)("io runIf false", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });

  it.io.scoped.skipIf(true)("scoped skipIf true", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.scoped.runIf(false)("scoped runIf false", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });

  it.fails("plain fails on assertion", (1).assert(strictEqualTo(2)));
  it.fails("plain fails on rejected promise", async () => {
    await Promise.reject(new Error("expected rejection"));
  });
  it.io.fails("io fails on assertion", IO.succeed(1).assertIO(strictEqualTo(2)));
  it.io.fails("io fails on effect failure", IO.haltNow(new Error("expected effect failure")));
  it.io.scoped.fails("scoped fails on assertion", () =>
    IO.acquireRelease(IO.succeed(1), () => IO.unit).flatMap((n) => IO.succeed(n).assertIO(strictEqualTo(2))),
  );

  afterAll(() => {
    expect(skippedRuns).toBe(0);
    expect(todoRuns).toBe(0);
  });
});

suite("vitest wrapper isolated multi-test checks", () => {
  it("verifies conditional counts and concurrent overlap in an isolated Vitest run", { timeout: 20_000 }, async () => {
    const pkgRoot = path.resolve(import.meta.dirname, "..", "..");
    const vitest  = await startVitest(["build/test/fixtures/vitest-isolated.fixture.js"], {
      root: pkgRoot,
      watch: false,
      run: true,
      maxConcurrency: 5,
      reporters: [],
      include: ["build/test/fixtures/vitest-isolated.fixture.js"],
    });
    try {
      expect(vitest.state.getUnhandledErrors()).toEqual([]);
      const modules = vitest.state.getTestModules();
      expect(modules).toHaveLength(1);
      const mod = modules[0]!;
      expect(mod.ok()).toBe(true);
      const tests = Array.from(mod.children.allTests());
      expect(tests).toHaveLength(23);
      const passed  = tests.filter((t) => t.result().state === "passed");
      const skipped = tests.filter((t) => t.result().state === "skipped");
      expect(passed).toHaveLength(17);
      expect(skipped).toHaveLength(6);
    } finally {
      await vitest.close();
    }
  });
});

suite("vitest wrapper tables parity with native Vitest", () => {
  it.each([[1, 2], 3])("mixed %# %j", (...args) => {
    if (Array.isArray(args[0])) {
      expect(args).toEqual([[1, 2]]);
    } else {
      expect(args).toEqual([3]);
    }
  });

  const scalarRows = [10, 20];
  const objectRows = [
    { name: "alpha", count: 1 },
    { name: "beta", count: 2 },
  ];
  const mutableTupleRows: Array<[number, string]> = [
    [1, "one"],
    [2, "two"],
  ];
  const readonlyTupleRows = [
    [3, "three"],
    [4, "four"],
  ] as const;
  const elevenTupleRows = [[1, "two", true, 4, "five", false, 7, "eight", true, 10, "eleven"]] as const;

  it.for(scalarRows)("scalar %i", (value: number, ctx: TestContext) => {
    expect(ctx.task.name).toBe(`scalar ${value}`);
  });

  it.for(objectRows)("obj $name=$count", (row, ctx) => {
    const _name: string     = row.name;
    const _count: number    = row.count;
    const _taskName: string = ctx.task.name;
    expect(_taskName).toBe(`obj ${_name}=${_count}`);
  });

  it.each(mutableTupleRows)("mut-tuple %i %s", (n, s) => {
    const _n: number = n;
    const _s: string = s;
    return _n.assert(strictEqualTo(n)) && _s.assert(strictEqualTo(s));
  });

  it.each(readonlyTupleRows)("ro-tuple %i %s", (n, s) => {
    const _n: 3 | 4            = n;
    const _s: "three" | "four" = s;
    return _n.assert(strictEqualTo(n)) && _s.assert(strictEqualTo(s));
  });

  it.each(elevenTupleRows)("eleven-tuple %i %s", (a, b, c, d, e, f, g, h, i, j, k) => {
    const _a: 1        = a;
    const _b: "two"    = b;
    const _c: true     = c;
    const _d: 4        = d;
    const _e: "five"   = e;
    const _f: false    = f;
    const _g: 7        = g;
    const _h: "eight"  = h;
    const _i: true     = i;
    const _j: 10       = j;
    const _k: "eleven" = k;
    return (
      _a.assert(strictEqualTo(1)) &&
      _b.assert(strictEqualTo("two")) &&
      _c.assert(strictEqualTo(true)) &&
      _d.assert(strictEqualTo(4)) &&
      _e.assert(strictEqualTo("five")) &&
      _f.assert(strictEqualTo(false)) &&
      _g.assert(strictEqualTo(7)) &&
      _h.assert(strictEqualTo("eight")) &&
      _i.assert(strictEqualTo(true)) &&
      _j.assert(strictEqualTo(10)) &&
      _k.assert(strictEqualTo("eleven"))
    );
  });

  it.for`
    a    | b
    ${1} | ${"x"}
    ${2} | ${"y"}
  `("tmpl $a $b", (row, ctx) => {
    const _taskName: string = ctx.task.name;
    expect(_taskName).toBe(`tmpl ${row.a} ${row.b}`);
  });

  it.each`
    a    | b
    ${1} | ${2}
    ${3} | ${4}
  `("each-tmpl $a+$b", (row) => {
    return (row.a + row.b > 0).assert(strictEqualTo(true));
  });

  // Empty tables register zero cases without failing this non-empty suite
  let emptyRuns = 0;
  it.each([])("empty each %s", () => {
    emptyRuns += 1;
  });
  it.for([])("empty for %s", () => {
    emptyRuns += 1;
  });

  // Todo tables do not execute supplied bodies
  let todoTableRuns = 0;
  const meta        = { group: "todo-table" } as TaskMeta;
  it.todo.each([1, 2])("todo each %i");
  it.todo.each([1, 2])("todo each opts %i", { meta });
  it.todo.each([1, 2])("todo each body %i", () => {
    todoTableRuns += 1;
  });
  it.todo.each([1, 2])("todo each both %i", { meta }, () => {
    todoTableRuns += 1;
  });

  it.concurrent.todo.for([1, 2])("todo for %i");
  it.concurrent.todo.for([1, 2])("todo for opts %i", { meta });
  it.concurrent.todo.for([1, 2])("todo for body %i", () => {
    todoTableRuns += 1;
  });
  it.concurrent.todo.for([1, 2])("todo for both %i", { meta }, () => {
    todoTableRuns += 1;
  });

  afterAll(() => {
    expect(emptyRuns).toBe(0);
    expect(todoTableRuns).toBe(0);
  });
});

suite("vitest wrapper IO and scope case isolation", () => {
  // Fresh TestEnvironment per IO case: adjusting TestClock in one row must not leak to another
  const seenTestClocks = new Set<TestClock>();
  it.io.each([1000, 2000])("fresh TestClock per IO case %i", (delta) =>
    Do((Δ) => {
      const tc      = Δ(IO.service(TestClock.Tag));
      const isFresh = !seenTestClocks.has(tc);
      seenTestClocks.add(tc);
      const before = Δ(tc.currentTime);
      Δ(TestClock.adjust(delta));
      const after = Δ(tc.currentTime);
      return (
        isFresh.assert(strictEqualTo(true)) && before.assert(strictEqualTo(0)) && after.assert(strictEqualTo(delta))
      );
    }),
  );

  // Scoped IO acquires and releases an independent scope per case on success AND failure
  const acquired: Array<string> = [];
  const released: Array<string> = [];
  let skippedScopedConstructed  = 0;

  it.io.scoped.skip.each(["skip-1", "skip-2"])("skipped scoped row %s", () => {
    skippedScopedConstructed += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });

  it.io.scoped.each(["ok-1", "ok-2"])("scoped success releases %s", (label) => {
    let localReleased = false;
    onTestFinished(() => {
      expect(localReleased).toBe(true);
    });
    return Do((Δ) => {
      const resource = Δ(
        IO.acquireRelease(
          IO.succeed(() => {
            acquired.push(label);
            return label;
          }),
          () =>
            IO.succeed(() => {
              localReleased = true;
              released.push(label);
            }),
        ),
      );
      return resource.assert(strictEqualTo(label));
    });
  });

  it.io.scoped.fails.for(["fail-1", "fail-2"])("scoped failure releases %s", (label) => {
    let localReleased = false;
    onTestFinished(() => {
      expect(localReleased).toBe(true);
    });
    return Do((Δ) => {
      Δ(
        IO.acquireRelease(
          IO.succeed(() => {
            acquired.push(label);
            return label;
          }),
          () =>
            IO.succeed(() => {
              localReleased = true;
              released.push(label);
            }),
        ),
      );
      return (1).assert(strictEqualTo(2));
    });
  });

  afterAll(() => {
    expect(skippedScopedConstructed).toBe(0);
    expect([...released].sort()).toEqual([...acquired].sort());
  });
});

// Uncalled compile-time negative tests
function _ordinaryTypeChecks() {
  // Options-last rejected on all variants
  // @ts-expect-error options-last is not supported
  it("plain options-last", () => undefined, { timeout: 1_000 });
  // @ts-expect-error options-last is not supported
  it.io("io options-last", () => IO.succeed(1).assertIO(strictEqualTo(1)), { timeout: 1_000 });
  // @ts-expect-error options-last is not supported
  it.io.scoped("scoped options-last", () => IO.succeed(1).assertIO(strictEqualTo(1)), { timeout: 1_000 });

  // Numeric timeout overloads rejected on all variants
  // @ts-expect-error numeric timeout is not supported
  it("plain numeric timeout", () => undefined, 1_000);
  // @ts-expect-error numeric timeout is not supported
  it.io("io numeric timeout", () => IO.succeed(1).assertIO(strictEqualTo(1)), 1_000);
  // @ts-expect-error numeric timeout is not supported
  it.io.scoped("scoped numeric timeout", () => IO.succeed(1).assertIO(strictEqualTo(1)), 1_000);

  // Bodyless calls without .todo rejected
  // @ts-expect-error bodyless call requires .todo
  it("plain bodyless");
  // @ts-expect-error bodyless call requires .todo
  it.skip("plain skip bodyless");
  // @ts-expect-error bodyless call requires .todo
  it.io("io bodyless");
  // @ts-expect-error bodyless call requires .todo
  it.io.scoped("scoped bodyless");

  // Variant changes after modifiers rejected
  // @ts-expect-error cannot switch variant after modifier
  void it.skip.io;
  // @ts-expect-error cannot switch variant after modifier
  void it.concurrent.io;
  // @ts-expect-error cannot switch variant after modifier
  void it.io.skip.scoped;
  // @ts-expect-error cannot switch variant after modifier
  void it.io.concurrent.scoped;

  // Post-table modifiers rejected
  // @ts-expect-error modifiers not allowed after .each
  void it.each([1]).skip;
  // @ts-expect-error modifiers not allowed after .for
  void it.for([1]).concurrent;

  // Bodyless tables without .todo rejected
  // @ts-expect-error bodyless table requires .todo
  it.each([1])("missing body");
  // @ts-expect-error bodyless table requires .todo
  it.for([1])("missing body");
  // @ts-expect-error bodyless table requires .todo
  it.io.each([1])("missing body");
  // @ts-expect-error bodyless table requires .todo
  it.io.scoped.for([1])("missing body");

  // Non-callback table bodies rejected
  // @ts-expect-error table body must be a callback
  it.each([1])("non-callback", (1).assert(strictEqualTo(1)));
  // @ts-expect-error table body must be a callback
  it.io.for([1])("non-callback", IO.succeed(1).assertIO(strictEqualTo(1)));

  // Unsupported argument orders on tables rejected
  // @ts-expect-error options-last not supported on .each
  it.each([1])("options-last", (_x) => undefined, { timeout: 1_000 });
  // @ts-expect-error numeric timeout not supported on .for
  it.for([1])("numeric-timeout", (_x) => undefined, 1_000);

  // Invalid IO requirements in table callbacks rejected
  // @ts-expect-error IO .each does not provide Scope
  it.io.each([1])("io each Scope", () => IO.scope.flatMap(() => IO.succeed(1).assertIO(strictEqualTo(1))));
  it.io.scoped.for([1])("scoped for CustomService", () =>
    // @ts-expect-error scoped IO .for does not provide CustomService
    IO.service(CustomServiceTag).flatMap(() => IO.succeed(1).assertIO(strictEqualTo(1))),
  );

  // Unsatisfied service requirements rejected
  // @ts-expect-error IO variant does not provide Scope
  it.io("io requires Scope", () => IO.scope.flatMap(() => IO.succeed(1).assertIO(strictEqualTo(1))));
  it.io("io requires CustomService", () =>
    // @ts-expect-error IO variant does not provide CustomService
    IO.service(CustomServiceTag).flatMap(() => IO.succeed(1).assertIO(strictEqualTo(1))),
  );
  it.io.scoped("scoped requires CustomService", () =>
    // @ts-expect-error scoped IO variant does not provide CustomService
    IO.service(CustomServiceTag).flatMap(() => IO.succeed(1).assertIO(strictEqualTo(1))),
  );
}
void _ordinaryTypeChecks;
