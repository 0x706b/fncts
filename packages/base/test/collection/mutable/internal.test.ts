import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";

import { TableIterator, tableSizeFor } from "@fncts/base/collection/mutable/internal";

interface TestNode {
  readonly value: number;
  next: TestNode | undefined;
}

function node(value: number, next?: TestNode): TestNode {
  return { value, next };
}

suite("mutable/internal", () => {
  suite("tableSizeFor", () => {
    test("0 returns 8", tableSizeFor(0).assert(strictEqualTo(8)));
    test("5 returns 8", tableSizeFor(5).assert(strictEqualTo(8)));
    test("16 returns 16", tableSizeFor(16).assert(strictEqualTo(16)));
    test("17 returns 32", tableSizeFor(17).assert(strictEqualTo(32)));
    test("1 << 30 returns 1 << 30", tableSizeFor(1 << 30).assert(strictEqualTo(1 << 30)));
    test("(1 << 30) + 1 returns 1 << 30", tableSizeFor((1 << 30) + 1).assert(strictEqualTo(1 << 30)));
    test("2 ** 31 returns 1 << 30", tableSizeFor(2 ** 31).assert(strictEqualTo(1 << 30)));
    test("Infinity returns 1 << 30", tableSizeFor(Infinity).assert(strictEqualTo(1 << 30)));
  });

  suite("TableIterator", () => {
    test("empty table returns done immediately", () => {
      const it  = new TableIterator<TestNode, number>([], (n) => n.value);
      const res = it.next();
      return res.done!.assert(isTrue) && (res.value === undefined).assert(isTrue);
    });

    test("skips undefined buckets in sparse table", () => {
      const table: Array<TestNode | undefined> = [undefined, node(1), undefined, undefined, node(2), undefined];
      const it                                 = new TableIterator(table, (n) => n.value);
      const values: number[]                   = [];
      let res                                  = it.next();
      while (!res.done) {
        values.push(res.value);
        res = it.next();
      }
      return values.assert(deepEqualTo([1, 2]));
    });

    test("traverses collision chains", () => {
      const table: Array<TestNode | undefined> = [node(1, node(2, node(3))), undefined, node(4, node(5))];
      const it                                 = new TableIterator(table, (n) => n.value);
      const values: number[]                   = [];
      let res                                  = it.next();
      while (!res.done) {
        values.push(res.value);
        res = it.next();
      }
      return values.assert(deepEqualTo([1, 2, 3, 4, 5]));
    });

    test("returns { done: true, value: undefined } repeatedly after exhaustion", () => {
      const it    = new TableIterator<TestNode, number>([node(1)], (n) => n.value);
      const first = it.next();
      const end1  = it.next();
      const end2  = it.next();
      return (
        first.done!.assert(isFalse) &&
        (first.value === 1).assert(isTrue) &&
        end1.done!.assert(isTrue) &&
        (end1.value === undefined).assert(isTrue) &&
        end2.done!.assert(isTrue) &&
        (end2.value === undefined).assert(isTrue)
      );
    });

    test("stays done after early return()", () => {
      const it    = new TableIterator<TestNode, number>([node(1), node(2)], (n) => n.value);
      const first = it.next();
      const ret   = it.return("stop");
      const after = it.next();
      return (
        first.done!.assert(isFalse) &&
        (first.value === 1).assert(isTrue) &&
        ret.done!.assert(isTrue) &&
        (ret.value === "stop").assert(isTrue) &&
        after.done!.assert(isTrue) &&
        (after.value === undefined).assert(isTrue)
      );
    });
  });
});
