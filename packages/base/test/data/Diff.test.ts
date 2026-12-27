import type { DiffConfig } from "@fncts/base/data/Diff";
import type { ShowOptions } from "@fncts/base/data/Showable";
import type { HashEq } from "@fncts/base/typeclass";

import { succeedNow } from "@fncts/base/control/Pure/core";
import {
  DiffConfigTag,
  diffSequence,
  initialDiffState,
  isDiffable,
  renderDiffResult,
  resolveDiffConfig,
  runDiffComputation,
} from "@fncts/base/data/Diff";
import { show, showableSymbol } from "@fncts/base/data/Showable";

const insensitive            = Diff.make<string>((a, b) => Diff.unknown.diff(a.toLowerCase(), b.toLowerCase()));
const config: HashEq<string> = {
  hash: () => 0,
  equals: (b) => (a) => a.toLowerCase() === b.toLowerCase(),
};

function display(result: DiffResult, options: Partial<ShowOptions> = {}, contextLines?: number) {
  return show({ [showableSymbol]: () => renderDiffResult(result, { contextLines }) }, { colors: false, ...options });
}

function cycle(depth: number) {
  const root: { next?: unknown } = {};
  let current                    = root;
  for (let i = 0; i < depth; i++) {
    current.next = {};
    current      = current.next as typeof root;
  }
  current.next = root;
  return root;
}

function equalNumbers(a: number, b: number) {
  return succeedNow(a === b);
}

suite("Diff", () => {
  suite("unknown", () => {
    test("uses Object.is and only splits multiline strings", () =>
      Diff.unknown.run(NaN, NaN).isIdentical().assert(isTrue) &&
      Diff.unknown.run(-0, 0).isDifferent().assert(isTrue) &&
      Diff.unknown.run("a", "b").isDifferent().assert(isTrue) &&
      Diff.unknown.run("a\nb", "a\nc").isLines().assert(isTrue));

    test("distinguishes missing keys from undefined and descends into arrays", () => {
      const result = Diff.unknown.run({ a: undefined, b: 1, c: [1] }, { b: 1, c: [2], d: undefined });
      return (result.isRecord() && result.entries.map(({ op }) => op._tag)).assert(
        deepEqualTo(["Remove", "Keep", "Change", "Add"]),
      );
    });

    test("reads declared struct fields but never invokes accessors during structural inspection", () => {
      class Person {
        constructor(private value: string) {}
        get name() {
          return this.value;
        }
      }
      const names = Diff.struct({ name: Diff.string });
      const own   = {
        get name() {
          return "A";
        },
      };
      const getter = {
        get name(): string {
          throw new Error("unexpected getter");
        },
      };
      return (
        names.run(new Person("A"), new Person("B")).hasChanges.assert(isTrue) &&
        names.run(own, new Person("A")).isIdentical().assert(isTrue) &&
        names
          .run(own, {
            get name() {
              return "B";
            },
          })
          .hasChanges.assert(isTrue) &&
        Diff.unknown.run(getter, { name: undefined }).hasChanges.assert(isTrue)
      );
    });

    test("pairs adjacent replacements by position and retains unmatched edits", () => {
      const before = [{ a: 1 }, { b: 1 }];
      const after  = [{ a: 2 }, { b: 2 }];
      const diff   = Diff.unknown.run(before, after);
      const extra  = Diff.unknown.run(before, [...after, 3]);
      const fewer  = Diff.unknown.run([...before, 3], after);
      return (
        (
          diff.isSequence() &&
          diff.ops.map(
            (op) =>
              op._tag === "Change" && op.diff.isRecord() && op.diff.entries.length === 1 && op.diff.entries[0]!.key,
          )
        ).assert(deepEqualTo(["a", "b"])) &&
        (extra.isSequence() && extra.ops.map((op) => op._tag)).assert(deepEqualTo(["Change", "Change", "Add"])) &&
        (fewer.isSequence() && fewer.ops.map((op) => op._tag)).assert(deepEqualTo(["Change", "Change", "Remove"]))
      );
    });

    test("retains key identity and ignores map order", () => {
      const key  = {};
      const diff = Diff.unknown.run(new Map([[key, 1]]), new Map([[{}, 1]]));
      return (
        (
          diff.isRecord() &&
          diff.entries[0]?.key === key &&
          diff.entries[0].keyKind === "value" &&
          diff.entries.length === 2
        ).assert(isTrue) &&
        Diff.unknown
          .run(
            new Map([
              [1, 2],
              [3, 4],
            ]),
            new Map([
              [3, 4],
              [1, 2],
            ]),
          )
          .isIdentical()
          .assert(isTrue) &&
        Diff.unknown
          .run(new Set([1, 2]), new Set([2, 3]))
          .isSet()
          .assert(isTrue)
      );
    });

    test("uses inherited methods but never invokes a protocol getter", () => {
      class Custom {
        [Symbol.diff]() {
          return succeedNow(DiffResult.lines([{ _tag: "Add", line: "custom" }]));
        }
      }
      const getter = {
        get [Symbol.diff](): never {
          throw new Error("getter ran");
        },
      };
      return (
        Diff.unknown.run(new Custom(), {}).isLines().assert(isTrue) &&
        isDiffable(getter).assert(isFalse) &&
        Diff.unknown.run(getter, {}).isRecord().assert(isTrue)
      );
    });

    test("trampolines nested comparisons with a raised depth limit", () => {
      const result = Diff.unknown.run(cycle(2100), cycle(2100), { maxDepth: 2000 });
      return result.hasChanges.assert(isTrue);
    });

    test("stops on active pairs and at the depth limit", () => {
      const a: unknown[] = [];
      const b: unknown[] = [];
      a.push(a);
      b.push(b);
      return (
        Diff.unknown.run(a, b).isIdentical().assert(isTrue) &&
        Diff.unknown.run(cycle(2), cycle(2)).isIdentical().assert(isTrue) &&
        Diff.unknown.run(cycle(20_000), cycle(20_000)).hasChanges.assert(isTrue) &&
        Diff.unknown.run(cycle(2), cycle(2), { maxDepth: 1 }).hasChanges.assert(isTrue)
      );
    });
  });

  suite("Diffable", () => {
    const pairs: Array<[string, unknown, unknown]> = [
      ["Just", Just(1), Just(2)],
      ["Left", Either.left(1), Either.left(2)],
      ["Right", Either.right(1), Either.right(2)],
      ["List", List(1), List(2)],
      ["Vector", Vector.single(1), Vector.single(2)],
      ["Conc", Conc(1), Conc(2)],
      ["HashMap", HashMap([1, 1]), HashMap([1, 2])],
      ["HashSet", HashSet.make(1), HashSet.make(2)],
    ];
    for (const [name, a, b] of pairs) {
      test(name, () => {
        const diff      = Diff.unknown.run(a, b);
        const container = diff.isRecord() || diff.isSequence() || diff.isSet();
        return isDiffable(a).assert(isTrue) && (container && diff.label === name && diff.hasChanges).assert(isTrue);
      });
    }
    test("empty variants and mismatched tags", () =>
      isDiffable(Nothing()).assert(isTrue) &&
      isDiffable(List.empty()).assert(isTrue) &&
      Diff.unknown.run(Just(1), Nothing()).isDifferent().assert(isTrue) &&
      Diff.unknown.run(Either.left(1), Either.right(1)).isDifferent().assert(isTrue));

    test("uses hash buckets for large maps and sets within a linear budget", () => {
      let map = HashMap<number, number>();
      let set = HashSet.make<number>();
      for (let i = 0; i < 1000; i++) {
        map = map.set(i, i);
        set = set.add(i);
      }
      const options = { maxBudget: 5000 };
      const result  = Diff.unknown.run(map, map.set(999, -1), options);
      const added   = Diff.unknown.run(set, set.add(1000), options);
      return (
        (
          result.isRecord() && result.entries.filter((entry) => entry.op._tag === "Change").map((entry) => entry.key)
        ).assert(deepEqualTo([999])) && (added.isSet() && added.ops.length === 1001).assert(isTrue)
      );
    });

    test("uses configured HashEq for set elements and map keys", () => {
      const a      = HashSet.emptyWith(config).add("A");
      const b      = HashSet.emptyWith(config).add("a");
      const set    = Diff.unknown.run(a.add("B"), b.add("C"));
      const map    = HashMap.makeWith<string, number>(config);
      const result = Diff.unknown.run(map.set("A", 1), map.set("a", 2));
      return (
        Diff.unknown.run(a, b).isIdentical().assert(isTrue) &&
        (set.isSet() && set.ops.map((op) => `${op._tag}:${op.value}`).sort()).assert(
          deepEqualTo(["Add:C", "Keep:A", "Remove:B"]),
        ) &&
        (result.isRecord() && result.entries.length === 1 && result.entries[0]?.op._tag === "Change").assert(isTrue)
      );
    });
  });

  suite("combinators", () => {
    test("keeps the caller's environment during matching and nested comparisons", () => {
      const options = resolveDiffConfig();
      const env     = Environment.empty.add(options, DiffConfigTag);
      const child   = Diff.make<number>((a, b) =>
        Pure.environmentWith((current: Environment<DiffConfig>) => {
          if (current !== env) {
            throw new Error("replaced the caller's environment");
          }
          return DiffResult.different(a, b);
        }),
      );
      const diff   = Diff.array(Diff.struct({ value: child }));
      const result = diff
        .diff([{ value: 1 }], [{ value: 2 }])
        .provideEnvironment(env)
        .unsafeRunStateResult(initialDiffState(options));
      return result.isSequence().assert(isTrue);
    });

    test("uses custom comparisons for matching and pairing", () => {
      const array = Diff.array(insensitive);
      const diff  = array.run(["A", "C"], ["a", "b"]);
      return (
        array.run(["A", "B"], ["a", "b"]).isIdentical().assert(isTrue) &&
        (diff.isSequence() && diff.ops.map((op) => op._tag)).assert(deepEqualTo(["Keep", "Change"])) &&
        Diff.iterable("Items", "[", "]", insensitive).run(["A"], ["a"]).isIdentical().assert(isTrue)
      );
    });

    test("matches each actual key once", () => {
      const diff = Diff.map(insensitive, insensitive).run(
        new Map([
          ["A", "X"],
          ["a", "x"],
        ]),
        new Map([["a", "x"]]),
      );
      return (diff.isRecord() && diff.entries.map(({ op }) => op._tag)).assert(deepEqualTo(["Keep", "Remove"]));
    });

    test("normalizes unchanged results", () => {
      const lower = Diff.string.contramap((s: string) => s.toLowerCase());
      return (
        Diff.struct({ key: lower }).run({ key: "A" }, { key: "a" }).isIdentical().assert(isTrue) &&
        Diff.set<string>((a, b) => a.toLowerCase() === b.toLowerCase())
          .run(new Set(["A"]), new Set(["a"]))
          .isIdentical()
          .assert(isTrue) &&
        Diff.string.run("a\nb", "a\nb").isIdentical().assert(isTrue) &&
        DiffResult.sequence(undefined, "[", "]", [{ _tag: "Change", diff: DiffResult.identical(1) }]).hasChanges.assert(
          isFalse,
        )
      );
    });
  });

  suite("bounded LCS", () => {
    test("charges prefix and suffix comparisons", () => {
      const input   = Array(100).fill(1);
      let calls     = 0;
      const compare = (a: number, b: number) => {
        calls++;
        return equalNumbers(a, b);
      };
      runDiffComputation(diffSequence(input, input, compare), { maxBudget: 5 });
      const prefix = calls;
      calls        = 0;
      runDiffComputation(diffSequence([0, ...input], [2, ...input], compare), { maxBudget: 5 });
      return prefix.assert(strictEqualTo(5)) && calls.assert(strictEqualTo(5));
    });

    test("applies the matrix cutoff after trimming", () => {
      const a        = Array.from({ length: 1000 }, (_, i) => i);
      const b        = a.slice();
      b[500]         = -1;
      const half     = a.slice(0, 500);
      const reversed = half.slice().reverse();
      // Leave enough budget for both matrices so only the matrix cutoff determines admission.
      const options = { maxBudget: 251_000 };
      const large   = runDiffComputation(
        diffSequence([-1, ...half, -2], [-1, ...reversed, 500, -2], equalNumbers),
        options,
      );
      return (
        runDiffComputation(diffSequence(a, b, equalNumbers, 1)).length.assert(strictEqualTo(1001)) &&
        runDiffComputation(diffSequence(half, reversed, equalNumbers), options).length.assert(strictEqualTo(999)) &&
        runDiffComputation(diffSequence(half, reversed, equalNumbers)).length.assert(strictEqualTo(1000)) &&
        large.length.assert(strictEqualTo(1003)) &&
        large[0]!._tag.assert(strictEqualTo("Keep")) &&
        large[1002]!._tag.assert(strictEqualTo("Keep"))
      );
    });

    test("abandons the whole matrix when recursive comparisons exhaust the budget", () => {
      const result = Diff.unknown.run([{ x: 1 }, { x: 2 }], [{ x: 2 }, { x: 1 }], { maxBudget: 15 });
      return (result.isSequence() && result.ops.map((op) => op._tag)).assert(
        deepEqualTo(["Remove", "Remove", "Add", "Add"]),
      );
    });

    test("bounds nested 400 by 400 disjoint arrays", () => {
      const matrix = (n: number) => Array.from({ length: 400 }, () => Array(400).fill(n));
      const a      = matrix(1);
      const b      = matrix(2);
      return (
        Diff.unknown.run(a, b).hasChanges.assert(isTrue) && Diff.array(Diff.array()).run(a, b).hasChanges.assert(isTrue)
      );
    });

    test("guards user-defined computations against recursion and exhausted budgets", () => {
      let calls                     = 0;
      const recursive: Diff<object> = Diff.make((a, b) => {
        calls++;
        return recursive.diff(a, b);
      });
      const a = {};
      const b = {};
      return (
        recursive.run(a, b).isIdentical().assert(isTrue) &&
        recursive.run(a, b, { maxDepth: 0 }).isDifferent().assert(isTrue) &&
        recursive.run(a, b, { maxBudget: 0 }).isDifferent().assert(isTrue) &&
        calls.assert(strictEqualTo(1))
      );
    });

    test("shares small budgets through explicit array and struct children", () => {
      let calls  = 0;
      const leaf = Diff.make<number>((a, b) => {
        calls++;
        return Diff.unknown.diff(a, b);
      });
      function bounded<A>(child: Diff<A>, value: A) {
        calls        = 0;
        const input  = Array.from({ length: 100 }, () => value);
        const result = Diff.array(child).run(input, input, { maxBudget: 15 });
        return result.hasChanges && calls > 0 && calls < 15;
      }
      return (
        bounded(Diff.array(leaf), [1]).assert(isTrue) && bounded(Diff.struct({ x: leaf }), { x: 1 }).assert(isTrue)
      );
    });
  });

  suite("render", () => {
    test("uses the sequence tag even when an operation carries extra line and op fields", () => {
      const added  = { _tag: "Add", value: 2, line: "other", op: { _tag: "Keep" } } as const;
      const result = DiffResult.sequence(undefined, "[", "]", [{ _tag: "Keep", value: 1 }, added]);
      return display(result, { maxArrayLength: 1 }).includes("+ 2").assert(isTrue);
    });

    test("escapes controls and distinguishes literal backslashes", () => {
      const prefix    = "x".repeat(81);
      const diff      = Diff.string.run(`${prefix}\x1b\n\x1b[2J`, `${prefix}\\x1B\ny`);
      const text      = display(diff);
      const formatted = DiffResult.lines([{ _tag: "Add", line: "\\x1B" }], { escapeBackslashes: false });
      return (
        text.includes("\x1b").assert(isFalse) &&
        text.includes(`${prefix}\\x1B`).assert(isTrue) &&
        text.includes(`${prefix}\\\\x1B`).assert(isTrue) &&
        display(formatted).assert(strictEqualTo("+ \\x1B")) &&
        display(diff, { colors: true }).includes("\x1b").assert(isTrue)
      );
    });
    test("collapses five unchanged lines on either outer edge with three lines of context", () => {
      const text = display(
        Diff.string.run("1\n2\n3\n4\n5\na\n6\n7\n8\n9\n10", "1\n2\n3\n4\n5\nb\n6\n7\n8\n9\n10"),
        {},
        3,
      );
      return text.assert(
        strictEqualTo("... 2 unchanged lines ...\n  3\n  4\n  5\n- a\n+ b\n  6\n  7\n  8\n... 2 unchanged lines ..."),
      );
    });
    test("collapses context and limits container depth", () =>
      display(Diff.unknown.run("a\nb\nc\nd", "a\nb\nc\ne"), {}, 1).includes("2 unchanged lines").assert(isTrue) &&
      display(Diff.unknown.run({ a: { b: { c: 1 } } }, { a: { b: { c: 2 } } }), { depth: 1 })
        .includes("[Object]")
        .assert(isTrue));
    test("reserves space for changes before context", () => {
      const diff = Diff.unknown.run([0, 1, 3], [0, 2, 3]);
      const many = Diff.unknown.run(Array(50).fill(1), Array(50).fill(2));
      return (
        [1, 2].every((maxArrayLength) => /- 1\s+\+ 2/.test(display(diff, { maxArrayLength }))).assert(isTrue) &&
        display(diff, { maxArrayLength: 0 }).includes("3 more items").assert(isTrue) &&
        display(many, { maxArrayLength: 3 }).includes("more items").assert(isTrue)
      );
    });
    test("formats map keys with the caller's string limit", () => {
      const result = Diff.unknown.run(new Map([["abcdef", 1]]), new Map([["abcdef", 2]]));
      return display(result, { maxStringLength: 2 }).includes("4 more characters").assert(isTrue);
    });
  });
});
