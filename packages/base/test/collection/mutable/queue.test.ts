import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";

import { Queue } from "@fncts/base/collection/mutable/Queue";

suite("MutableQueue", () => {
  suite("empty", () => {
    test("returns an empty Queue instance", () => {
      const q = Queue.empty<number>();
      return (q instanceof Queue).assert(isTrue) && q.length.assert(strictEqualTo(0)) && q.isEmpty.assert(isTrue);
    });

    test("supports custom initialSize", () => {
      const q      = Queue.empty<number>(32);
      const length = (q as unknown as { array: unknown[] }).array.length;
      return (
        (q instanceof Queue).assert(isTrue) &&
        q.length.assert(strictEqualTo(0)) &&
        q.isEmpty.assert(isTrue) &&
        length.assert(strictEqualTo(64))
      );
    });

    test("throws on negative initialSize", () => {
      let caught: unknown;
      try {
        Queue.empty(-1);
      } catch (err) {
        caught = err;
      }
      return (
        (caught instanceof Error).assert(isTrue) &&
        ((caught as Error).message === "Non-negative array size required").assert(isTrue)
      );
    });

    test("throws on initialSize >= 1 << 30", () => {
      const len = 1 << 30;
      let caught: unknown;
      try {
        Queue.empty(len);
      } catch (err) {
        caught = err;
      }
      return (
        (caught instanceof Error).assert(isTrue) &&
        ((caught as Error).message === `ArrayDeque too big - cannot allocate ArrayDeque of length ${len}`).assert(
          isTrue,
        )
      );
    });
  });

  suite("enqueue / dequeue", () => {
    test("preserves FIFO order and updates length and toArray", () => {
      const q = Queue.empty<number>();
      q.enqueue(1).enqueue(2).enqueue(3);
      const afterEnqueue = q.length.assert(strictEqualTo(3)) && q.toArray().assert(deepEqualTo([1, 2, 3]));
      const first        = q.dequeue();
      const second       = q.dequeue();
      const mid          = q.length.assert(strictEqualTo(1)) && q.toArray().assert(deepEqualTo([3]));
      const third        = q.dequeue();
      return (
        afterEnqueue &&
        first.assert(strictEqualTo(1)) &&
        second.assert(strictEqualTo(2)) &&
        mid &&
        third.assert(strictEqualTo(3)) &&
        q.isEmpty.assert(isTrue)
      );
    });

    test("dequeue on empty Queue throws NoSuchElementError", () => {
      const q = Queue.empty<number>();
      let caught: unknown;
      try {
        q.dequeue();
      } catch (err) {
        caught = err;
      }
      return (caught instanceof NoSuchElementError).assert(isTrue);
    });
  });
});
