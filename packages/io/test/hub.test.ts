import { deepEqualTo } from "@fncts/test/control/Assertion";

suite("Hub", () => {
  suite("publishAll", () => {
    for (const [label, capacity] of [
      ["capacity 1 (BoundedHubSingle)", 1],
      ["capacity 2 (BoundedHubPow2)", 2],
      ["capacity 3 (BoundedHubArb)", 3],
    ] as const) {
      test.io(
        `drops values with no subscribers (${label})`,
        Do((Δ) => {
          const hub       = Δ(Hub.makeBounded<number>(capacity));
          const published = Δ(hub.publishAll([1, 2, 3, 4]));
          const size      = Δ(hub.size);
          return published.assert(isTrue) && size.assert(strictEqualTo(0));
        }),
      );

      test.io(
        `delivers exact items and advances refcounts across batches (${label})`,
        IO.scoped(
          Do((Δ) => {
            const hub  = Δ(Hub.makeBounded<number>(capacity));
            const sub1 = Δ(hub.subscribe);
            const sub2 = Δ(hub.subscribe);

            const first = Array.from({ length: capacity }, (_, i) => i + 1);
            Δ(hub.publishAll(first));
            const r1a = Δ(sub1.takeAll);
            const r2a = Δ(sub2.takeAll);

            const second = Array.from({ length: capacity }, (_, i) => i + 10);
            const pub2   = Δ(hub.publishAll(second));
            const r1b    = Δ(sub1.takeAll);
            const r2b    = Δ(sub2.takeAll);
            const size   = Δ(hub.size);

            return (
              r1a.toArray.assert(deepEqualTo(first)) &&
              r2a.toArray.assert(deepEqualTo(first)) &&
              pub2.assert(isTrue) &&
              r1b.toArray.assert(deepEqualTo(second)) &&
              r2b.toArray.assert(deepEqualTo(second)) &&
              size.assert(strictEqualTo(0))
            );
          }),
        ),
      );
    }
  });
});
