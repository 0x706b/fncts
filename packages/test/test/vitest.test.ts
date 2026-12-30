import type {} from "@fncts/test/global";
import type { TaskMeta } from "vitest";

import { check, checkAllConcurrently, checkAllIOConcurrently, checkIO } from "@fncts/test/api";
import { strictEqualTo } from "@fncts/test/control/Assertion";
import { beforeEach, describe as vDescribe, expect, suite as vSuite, test as vTest, vi } from "vitest";

interface RecordedRegistration {
  readonly chain: ReadonlyArray<string>;
  readonly tableMethod?: "each" | "for";
  readonly tableArgs?: ReadonlyArray<unknown>;
  readonly tableReceiverMatched?: boolean;
  readonly conditionalReceiversMatched: ReadonlyArray<boolean>;
  readonly args: ReadonlyArray<unknown>;
}

const mockState = vi.hoisted(() => {
  const registrations: Array<RecordedRegistration> = [];

  function makeNode(chain: ReadonlyArray<string>, conditionalReceiversMatched: ReadonlyArray<boolean>): any {
    const node: any = function (...args: Array<unknown>) {
      registrations.push({
        chain,
        conditionalReceiversMatched,
        args,
      });
    };

    const simpleModifiers = ["concurrent", "skip", "only", "todo", "fails"] as const;
    for (const mod of simpleModifiers) {
      Object.defineProperty(node, mod, {
        configurable: true,
        enumerable: true,
        get() {
          return makeNode([...chain, mod], conditionalReceiversMatched);
        },
      });
    }

    node.skipIf = function (this: unknown, condition: unknown) {
      return makeNode(
        [...chain, `skipIf(${String(Boolean(condition))})`],
        [...conditionalReceiversMatched, this === node],
      );
    };

    node.runIf = function (this: unknown, condition: unknown) {
      return makeNode(
        [...chain, `runIf(${String(Boolean(condition))})`],
        [...conditionalReceiversMatched, this === node],
      );
    };

    node.each = function (this: unknown, ...tableArgs: Array<unknown>) {
      const receiverMatched = this === node;
      return (...args: Array<unknown>) => {
        registrations.push({
          chain,
          tableMethod: "each",
          tableArgs,
          tableReceiverMatched: receiverMatched,
          conditionalReceiversMatched,
          args,
        });
      };
    };

    node.for = function (this: unknown, ...tableArgs: Array<unknown>) {
      const receiverMatched = this === node;
      return (...args: Array<unknown>) => {
        registrations.push({
          chain,
          tableMethod: "for",
          tableArgs,
          tableReceiverMatched: receiverMatched,
          conditionalReceiversMatched,
          args,
        });
      };
    };

    return node;
  }

  const mockIt = makeNode([], []);

  return {
    registrations,
    mockIt,
    reset() {
      registrations.length = 0;
    },
  };
});

vi.mock("vitest", async (importOriginal) => {
  // Spreading exports does not need Vitest's recursive module types.
  const actual = await importOriginal<object>();
  return {
    ...actual,
    it: mockState.mockIt,
  };
});

import { describe, it, suite, test } from "@fncts/test/vitest";

vDescribe("vitest wrapper registration (isolated)", () => {
  beforeEach(() => {
    mockState.reset();
  });

  vTest("preserves aliases and root property helpers", () => {
    expect(test).toBe(it);
    expect(describe).toBe(vDescribe);
    expect(suite).toBe(vSuite);
    expect(it.check).toBe(check);
    expect(it.checkIO).toBe(checkIO);
    expect(it.checkAll).toBe(checkAllConcurrently);
    expect(it.checkAllIO).toBe(checkAllIOConcurrently);
  });

  vTest("records ordinary registrations for it, it.io, and it.io.scoped without running bodies", () => {
    let called = 0;
    const body = () => {
      called += 1;
    };
    const ioBody = () => {
      called += 1;
      return IO.succeedNow(true as any);
    };

    it("plain", body);
    it.io("io", ioBody);
    it.io.scoped("scoped", ioBody);

    expect(called).toBe(0);
    expect(mockState.registrations).toHaveLength(3);

    expect(mockState.registrations[0]?.chain).toEqual([]);
    expect(mockState.registrations[0]?.args[0]).toBe("plain");
    expect(mockState.registrations[0]?.args[1]).toEqual({ concurrent: true });
    expect(typeof mockState.registrations[0]?.args[2]).toBe("function");

    expect(mockState.registrations[1]?.chain).toEqual([]);
    expect(mockState.registrations[1]?.args[0]).toBe("io");
    expect(mockState.registrations[1]?.args).toHaveLength(2);
    expect(typeof mockState.registrations[1]?.args[1]).toBe("function");

    expect(mockState.registrations[2]?.chain).toEqual([]);
    expect(mockState.registrations[2]?.args[0]).toBe("scoped");
    expect(mockState.registrations[2]?.args).toHaveLength(2);
    expect(typeof mockState.registrations[2]?.args[1]).toBe("function");
  });

  vTest("forwards options before the adapted callback without mutating caller options", () => {
    const sharedOptions = { timeout: 1234 };
    it("plain-opts", sharedOptions, () => undefined);
    it.io("io-opts", sharedOptions, () => IO.succeedNow(true as any));
    it.io.scoped("scoped-opts", sharedOptions, () => IO.succeedNow(true as any));

    expect(sharedOptions).toEqual({ timeout: 1234 });
    expect(mockState.registrations[0]?.args[1]).toEqual({ timeout: 1234, concurrent: true });
    expect(mockState.registrations[0]?.args[1]).not.toBe(sharedOptions);
    expect(mockState.registrations[1]?.args[1]).toEqual({ timeout: 1234 });
    expect(mockState.registrations[1]?.args[1]).not.toBe(sharedOptions);
    expect(mockState.registrations[2]?.args[1]).toEqual({ timeout: 1234 });
    expect(mockState.registrations[2]?.args[1]).not.toBe(sharedOptions);
  });

  vTest("supports all four ordinary todo forms on all variants and preserves meta without handlers", () => {
    let called = 0;
    const body = () => {
      called += 1;
    };
    const ioBody = () => {
      called += 1;
      return IO.succeedNow(true as any);
    };
    const meta = { ticket: "TEST-1" } as TaskMeta;

    it.todo("p-name");
    it.todo("p-opts", { meta });
    it.todo("p-body", body);
    it.todo("p-both", { meta, timeout: 500 }, body);

    it.io.todo("i-name");
    it.io.todo("i-opts", { meta });
    it.io.todo("i-body", ioBody);
    it.io.todo("i-both", { meta, timeout: 500 }, ioBody);

    it.io.scoped.todo("s-name");
    it.io.scoped.todo("s-opts", { meta });
    it.io.scoped.todo("s-body", ioBody);
    it.io.scoped.todo("s-both", { meta, timeout: 500 }, ioBody);

    // Chaining modifiers after todo preserves bodyless overloads and options
    it.todo.skip("p-todo-skip", { meta });
    it.io.todo.concurrent("i-todo-conc", { meta });

    expect(called).toBe(0);

    // Plain todo without handler: concurrent default applied, no handler arg
    expect(mockState.registrations[0]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[0]?.args).toEqual(["p-name", { concurrent: true }]);

    expect(mockState.registrations[1]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[1]?.args).toEqual(["p-opts", { meta, concurrent: true }]);

    expect(mockState.registrations[2]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[2]?.args[0]).toBe("p-body");
    expect(mockState.registrations[2]?.args[1]).toEqual({ concurrent: true });
    expect(typeof mockState.registrations[2]?.args[2]).toBe("function");

    expect(mockState.registrations[3]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[3]?.args[0]).toBe("p-both");
    expect(mockState.registrations[3]?.args[1]).toEqual({ meta, timeout: 500, concurrent: true });
    expect(typeof mockState.registrations[3]?.args[2]).toBe("function");

    // IO todo without handler: concurrent omitted, no handler arg
    expect(mockState.registrations[4]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[4]?.args).toEqual(["i-name"]);

    expect(mockState.registrations[5]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[5]?.args).toEqual(["i-opts", { meta }]);

    expect(mockState.registrations[6]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[6]?.args[0]).toBe("i-body");
    expect(mockState.registrations[6]?.args).toHaveLength(2);
    expect(typeof mockState.registrations[6]?.args[1]).toBe("function");

    expect(mockState.registrations[7]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[7]?.args[0]).toBe("i-both");
    expect(mockState.registrations[7]?.args[1]).toEqual({ meta, timeout: 500 });
    expect(typeof mockState.registrations[7]?.args[2]).toBe("function");

    // Scoped IO todo without handler: concurrent omitted, no handler arg
    expect(mockState.registrations[8]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[8]?.args).toEqual(["s-name"]);

    expect(mockState.registrations[9]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[9]?.args).toEqual(["s-opts", { meta }]);

    expect(mockState.registrations[10]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[10]?.args[0]).toBe("s-body");
    expect(mockState.registrations[10]?.args).toHaveLength(2);
    expect(typeof mockState.registrations[10]?.args[1]).toBe("function");

    expect(mockState.registrations[11]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[11]?.args[0]).toBe("s-both");
    expect(mockState.registrations[11]?.args[1]).toEqual({ meta, timeout: 500 });
    expect(typeof mockState.registrations[11]?.args[2]).toBe("function");

    expect(mockState.registrations[12]?.chain).toEqual(["todo", "skip"]);
    expect(mockState.registrations[12]?.args).toEqual(["p-todo-skip", { meta, concurrent: true }]);

    expect(mockState.registrations[13]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[13]?.args).toEqual(["i-todo-conc", { meta, concurrent: true }]);
  });

  vTest("forwards modifier chains, preserves receivers, and keeps branches independent", () => {
    const base = it.skip;
    base.concurrent("skip-conc", () => undefined);
    base.sequential("skip-seq", () => undefined);
    base("skip-default", () => undefined);

    it.concurrent.skip("conc-skip", () => undefined);
    it.only("only-plain", () => undefined);
    it.io.only("only-io", () => IO.succeedNow(true as any));
    it.io.scoped.only("only-scoped", () => IO.succeedNow(true as any));
    it.fails.skipIf(true).runIf(false)("cond-chain", () => undefined);
    it.io
      .skipIf(false)
      .runIf(true)
      .fails("io-cond-chain", () => IO.succeedNow(true as any));

    expect(mockState.registrations[0]?.chain).toEqual(["skip"]);
    expect(mockState.registrations[0]?.args[1]).toEqual({ concurrent: true });

    expect(mockState.registrations[1]?.chain).toEqual(["skip"]);
    expect(mockState.registrations[1]?.args[1]).toEqual({ concurrent: false });

    expect(mockState.registrations[2]?.chain).toEqual(["skip"]);
    expect(mockState.registrations[2]?.args[1]).toEqual({ concurrent: true });

    expect(mockState.registrations[3]?.chain).toEqual(["skip"]);
    expect(mockState.registrations[3]?.args[1]).toEqual({ concurrent: true });

    expect(mockState.registrations[4]?.chain).toEqual(["only"]);
    expect(mockState.registrations[4]?.args[1]).toEqual({ concurrent: true });

    expect(mockState.registrations[5]?.chain).toEqual(["only"]);
    expect(mockState.registrations[5]?.args).toHaveLength(2);

    expect(mockState.registrations[6]?.chain).toEqual(["only"]);
    expect(mockState.registrations[6]?.args).toHaveLength(2);

    expect(mockState.registrations[7]?.chain).toEqual(["fails", "skipIf(true)", "runIf(false)"]);
    expect(mockState.registrations[7]?.conditionalReceiversMatched).toEqual([true, true]);
    expect(mockState.registrations[7]?.args[1]).toEqual({ concurrent: true });

    expect(mockState.registrations[8]?.chain).toEqual(["skipIf(false)", "runIf(true)", "fails"]);
    expect(mockState.registrations[8]?.conditionalReceiversMatched).toEqual([true, true]);
    expect(mockState.registrations[8]?.args).toHaveLength(2);
  });

  vTest("resolves scheduling precedence on all variants without mutating options", () => {
    const body     = () => undefined;
    const ioBody   = () => IO.succeedNow(true as any);
    const optTrue  = { concurrent: true, timeout: 100 };
    const optFalse = { concurrent: false, timeout: 200 };
    const optUnset = { timeout: 5000 };

    it("plain-opt-false", optFalse, body);
    it.io("io-unset-no-opts", ioBody);
    it.io("io-unset-with-opts", optUnset, ioBody);
    it.io.scoped("scoped-unset-with-opts", optUnset, ioBody);

    it.concurrent.sequential("plain-cs", optTrue, body);
    it.sequential.concurrent("plain-sc", optFalse, body);

    it.io.concurrent.sequential("io-cs", optTrue, ioBody);
    it.io.sequential.concurrent("io-sc", optFalse, ioBody);

    it.io.scoped.concurrent.sequential("scoped-cs", optTrue, ioBody);
    it.io.scoped.sequential.concurrent("scoped-sc", optFalse, ioBody);

    expect(optTrue).toEqual({ concurrent: true, timeout: 100 });
    expect(optFalse).toEqual({ concurrent: false, timeout: 200 });
    expect(optUnset).toEqual({ timeout: 5000 });

    expect(mockState.registrations[0]?.args[1]).toEqual({ concurrent: false, timeout: 200 });
    expect(mockState.registrations[1]?.args).toHaveLength(2);
    expect(mockState.registrations[2]?.args[1]).toEqual({ timeout: 5000 });
    expect("concurrent" in (mockState.registrations[2]?.args[1] as object)).toBe(false);
    expect(mockState.registrations[3]?.args[1]).toEqual({ timeout: 5000 });
    expect("concurrent" in (mockState.registrations[3]?.args[1] as object)).toBe(false);

    // Native chain never receives .concurrent or .sequential
    for (const reg of mockState.registrations) {
      expect(reg.chain).toEqual([]);
    }

    expect(mockState.registrations[4]?.args[1]).toEqual({ concurrent: false, timeout: 100 });
    expect(mockState.registrations[5]?.args[1]).toEqual({ concurrent: true, timeout: 200 });
    expect(mockState.registrations[6]?.args[1]).toEqual({ concurrent: false, timeout: 100 });
    expect(mockState.registrations[7]?.args[1]).toEqual({ concurrent: true, timeout: 200 });
    expect(mockState.registrations[8]?.args[1]).toEqual({ concurrent: false, timeout: 100 });
    expect(mockState.registrations[9]?.args[1]).toEqual({ concurrent: true, timeout: 200 });
  });

  vTest("forwards .each and .for tables, preserves receivers, and resolves scheduling precedence", () => {
    const rows     = [1, 2];
    const optTrue  = { concurrent: true, timeout: 100 };
    const optFalse = { concurrent: false, timeout: 200 };
    const optUnset = { timeout: 300 };
    const body     = (_x: number) => undefined;
    const ioBody   = (_x: number) => IO.succeedNow(true as any);

    it.each(rows)("plain-each %i", optUnset, body);
    it.for(rows)("plain-for %i", optUnset, body);

    it.io.each(rows)("io-each %i", optUnset, ioBody);
    it.io.for(rows)("io-for %i", optUnset, ioBody);

    it.io.scoped.each(rows)("scoped-each %i", optUnset, ioBody);
    it.io.scoped.for(rows)("scoped-for %i", optUnset, ioBody);

    it.concurrent.sequential.each(rows)("plain-cs-each %i", optTrue, body);
    it.sequential.concurrent.each(rows)("plain-sc-each %i", optFalse, body);
    it.concurrent.sequential.for(rows)("plain-cs-for %i", optTrue, body);
    it.sequential.concurrent.for(rows)("plain-sc-for %i", optFalse, body);

    it.io.concurrent.sequential.each(rows)("io-cs-each %i", optTrue, ioBody);
    it.io.sequential.concurrent.for(rows)("io-sc-for %i", optFalse, ioBody);

    it.io.scoped.concurrent.sequential.each(rows)("scoped-cs-each %i", optTrue, ioBody);
    it.io.scoped.sequential.concurrent.for(rows)("scoped-sc-for %i", optFalse, ioBody);

    // Tagged template forwarding
    it.each`
      a    | b
      ${1} | ${2}
    `("tmpl-each $a $b", (_row) => undefined);
    it.for`
      a    | b
      ${1} | ${2}
    `("tmpl-for $a $b", (_row) => undefined);

    expect(optTrue).toEqual({ concurrent: true, timeout: 100 });
    expect(optFalse).toEqual({ concurrent: false, timeout: 200 });
    expect(optUnset).toEqual({ timeout: 300 });

    for (const reg of mockState.registrations) {
      expect(reg.tableReceiverMatched).toBe(true);
      expect(reg.chain).toEqual([]);
    }

    expect(mockState.registrations[0]?.tableMethod).toBe("each");
    expect(mockState.registrations[0]?.tableArgs).toEqual([rows]);
    expect(mockState.registrations[0]?.args[1]).toEqual({ timeout: 300, concurrent: true });

    expect(mockState.registrations[1]?.tableMethod).toBe("for");
    expect(mockState.registrations[1]?.args[1]).toEqual({ timeout: 300, concurrent: true });

    expect(mockState.registrations[2]?.args[1]).toEqual({ timeout: 300 });
    expect("concurrent" in (mockState.registrations[2]?.args[1] as object)).toBe(false);
    expect(mockState.registrations[3]?.args[1]).toEqual({ timeout: 300 });
    expect("concurrent" in (mockState.registrations[3]?.args[1] as object)).toBe(false);
    expect(mockState.registrations[4]?.args[1]).toEqual({ timeout: 300 });
    expect("concurrent" in (mockState.registrations[4]?.args[1] as object)).toBe(false);
    expect(mockState.registrations[5]?.args[1]).toEqual({ timeout: 300 });
    expect("concurrent" in (mockState.registrations[5]?.args[1] as object)).toBe(false);

    expect(mockState.registrations[6]?.args[1]).toEqual({ timeout: 100, concurrent: false });
    expect(mockState.registrations[7]?.args[1]).toEqual({ timeout: 200, concurrent: true });
    expect(mockState.registrations[8]?.args[1]).toEqual({ timeout: 100, concurrent: false });
    expect(mockState.registrations[9]?.args[1]).toEqual({ timeout: 200, concurrent: true });
    expect(mockState.registrations[10]?.args[1]).toEqual({ timeout: 100, concurrent: false });
    expect(mockState.registrations[11]?.args[1]).toEqual({ timeout: 200, concurrent: true });
    expect(mockState.registrations[12]?.args[1]).toEqual({ timeout: 100, concurrent: false });
    expect(mockState.registrations[13]?.args[1]).toEqual({ timeout: 200, concurrent: true });

    expect(mockState.registrations[14]?.tableMethod).toBe("each");
    expect(Array.isArray(mockState.registrations[14]?.tableArgs?.[0])).toBe(true);
    expect(mockState.registrations[14]?.tableArgs?.slice(1)).toEqual([1, 2]);
    expect(mockState.registrations[15]?.tableMethod).toBe("for");
    expect(Array.isArray(mockState.registrations[15]?.tableArgs?.[0])).toBe(true);
    expect(mockState.registrations[15]?.tableArgs?.slice(1)).toEqual([1, 2]);
  });

  vTest("supports all four todo forms through .each and .for without handlers for bodyless calls", () => {
    const rows = [1, 2];
    const meta = { ticket: "TABLE-TODO" } as TaskMeta;
    let called = 0;
    const body = (_x: number) => {
      called += 1;
    };
    const ioBody = (_x: number) => {
      called += 1;
      return IO.succeedNow(true as any);
    };

    it.todo.each(rows)("case %i");
    it.todo.each(rows)("case %i opts", { meta });
    it.todo.each(rows)("case %i body", body);
    it.todo.each(rows)("case %i both", { meta }, body);

    it.concurrent.todo.for(rows)("for %i");
    it.concurrent.todo.for(rows)("for %i opts", { meta });
    it.concurrent.todo.for(rows)("for %i body", body);
    it.concurrent.todo.for(rows)("for %i both", { meta }, body);

    it.io.todo.each(rows)("io-case %i");
    it.io.todo.for(rows)("io-for %i", { meta });
    it.io.todo.for(rows)("io-for %i body", ioBody);
    it.io.scoped.todo.each(rows)("scoped-case %i", { meta });
    it.io.scoped.todo.for(rows)("scoped-for %i");

    expect(called).toBe(0);

    expect(mockState.registrations[0]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[0]?.tableMethod).toBe("each");
    expect(mockState.registrations[0]?.args).toEqual(["case %i", { concurrent: true }]);

    expect(mockState.registrations[1]?.args).toEqual(["case %i opts", { meta, concurrent: true }]);
    expect(mockState.registrations[2]?.args).toHaveLength(3);
    expect(typeof mockState.registrations[2]?.args[2]).toBe("function");
    expect(mockState.registrations[3]?.args[1]).toEqual({ meta, concurrent: true });
    expect(typeof mockState.registrations[3]?.args[2]).toBe("function");

    expect(mockState.registrations[4]?.chain).toEqual(["todo"]);
    expect(mockState.registrations[4]?.tableMethod).toBe("for");
    expect(mockState.registrations[4]?.args).toEqual(["for %i", { concurrent: true }]);

    expect(mockState.registrations[5]?.args).toEqual(["for %i opts", { meta, concurrent: true }]);
    expect(mockState.registrations[6]?.args).toHaveLength(3);
    expect(typeof mockState.registrations[6]?.args[2]).toBe("function");
    expect(mockState.registrations[7]?.args[1]).toEqual({ meta, concurrent: true });
    expect(typeof mockState.registrations[7]?.args[2]).toBe("function");

    expect(mockState.registrations[8]?.args).toEqual(["io-case %i"]);
    expect(mockState.registrations[9]?.args).toEqual(["io-for %i", { meta }]);
    expect(mockState.registrations[10]?.args).toHaveLength(2);
    expect(typeof mockState.registrations[10]?.args[1]).toBe("function");
    expect(mockState.registrations[11]?.args).toEqual(["scoped-case %i", { meta }]);
    expect(mockState.registrations[12]?.args).toEqual(["scoped-for %i"]);
  });

  vTest("discards native context arguments for ordinary registrations while forwarding table arguments", async () => {
    const fakeContext = { task: { name: "fake-ctx" } };
    const plainSeen: Array<{ argc: number; value: unknown }>  = [];
    const ioSeen: Array<{ argc: number; value: unknown }>     = [];
    const scopedSeen: Array<{ argc: number; value: unknown }> = [];
    const eachSeen: Array<Array<unknown>>                     = [];
    const forSeen: Array<Array<unknown>>                      = [];

    it("plain-no-args", function (this: unknown, value = 42) {
      plainSeen.push({ argc: arguments.length, value });
      return value.assert(strictEqualTo(42));
    });
    it.io("io-no-args", function (this: unknown, value = 42) {
      ioSeen.push({ argc: arguments.length, value });
      return IO.succeed(value).assertIO(strictEqualTo(42));
    });
    it.io.scoped("scoped-no-args", function (this: unknown, value = 42) {
      scopedSeen.push({ argc: arguments.length, value });
      return IO.succeed(value).assertIO(strictEqualTo(42));
    });
    it.each([7])("each-forwards %i", (...args: Array<unknown>) => {
      eachSeen.push(args);
    });
    it.for([9])("for-forwards %i", (...args: Array<unknown>) => {
      forSeen.push(args);
    });

    const getCallback = (idx: number) => {
      const args = mockState.registrations[idx]!.args;
      return args[args.length - 1] as (...args: Array<unknown>) => unknown;
    };

    await getCallback(0)(fakeContext);
    await getCallback(1)(fakeContext);
    await getCallback(2)(fakeContext);
    await getCallback(3)(7);
    await getCallback(4)(9, fakeContext);

    expect(plainSeen).toEqual([{ argc: 0, value: 42 }]);
    expect(ioSeen).toEqual([{ argc: 0, value: 42 }]);
    expect(scopedSeen).toEqual([{ argc: 0, value: 42 }]);
    expect(eachSeen).toEqual([[7]]);
    expect(forSeen).toEqual([[9, fakeContext]]);
  });

  vTest("preserves rendered message and first user stack frame through the adapter for all variants", async () => {
    it("plain-fail", () => (1).assert(strictEqualTo(2)));
    it.io("io-fail", () => IO.succeed(3).assertIO(strictEqualTo(4)));
    it.io.scoped("scoped-fail", () =>
      IO.acquireRelease(IO.succeed(5), () => IO.unit).flatMap((n) => IO.succeed(n).assertIO(strictEqualTo(6))),
    );
    it.each([7])("plain-each-fail %i", (n) => n.assert(strictEqualTo(8)));
    it.for([9])("plain-for-fail %i", (n) => n.assert(strictEqualTo(10)));
    it.io.each([11])("io-each-fail %i", (n) => IO.succeed(n).assertIO(strictEqualTo(12)));
    it.io.scoped.for([13])("scoped-for-fail %i", (n) =>
      IO.acquireRelease(IO.succeed(n), () => IO.unit).flatMap((v) => IO.succeed(v).assertIO(strictEqualTo(14))),
    );

    const cases: ReadonlyArray<{
      idx: number;
      callArgs: ReadonlyArray<unknown>;
      expected: string;
      actual: string;
    }> = [
      { idx: 0, callArgs: [{ task: { name: "ctx" } }], expected: "2", actual: "1" },
      { idx: 1, callArgs: [{ task: { name: "ctx" } }], expected: "4", actual: "3" },
      { idx: 2, callArgs: [{ task: { name: "ctx" } }], expected: "6", actual: "5" },
      { idx: 3, callArgs: [7], expected: "8", actual: "7" },
      { idx: 4, callArgs: [9, { task: { name: "ctx" } }], expected: "10", actual: "9" },
      { idx: 5, callArgs: [11], expected: "12", actual: "11" },
      { idx: 6, callArgs: [13, { task: { name: "ctx" } }], expected: "14", actual: "13" },
    ];

    for (const c of cases) {
      const args    = mockState.registrations[c.idx]!.args;
      const adapted = args[args.length - 1] as (...args: Array<unknown>) => unknown;
      let caught: Error | undefined;
      try {
        await adapted(...c.callArgs);
      } catch (e) {
        caught = e as Error;
      }
      expect(caught).toBeInstanceOf(Error);
      expect(caught?.message).toContain("Expected:");
      expect(caught?.message).toContain("Actual:");
      expect(caught?.message).toContain(c.expected);
      expect(caught?.message).toContain(c.actual);

      const firstFrame = caught?.stack?.split("\n").find((line) => /^\s+at\s/.test(line));
      expect(firstFrame).toBeDefined();
      expect(firstFrame).toContain("vitest.test.ts");
      expect(firstFrame).not.toContain("vitest.ts");
    }
  });
});
