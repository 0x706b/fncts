import { asyncScheduler } from "@fncts/observable/AsyncScheduler";
import { Observable } from "@fncts/observable/Observable";
import { suite, test } from "@fncts/test/vitest";
import { expect, vi } from "vitest";

suite("Observable", () => {
  const values = [
    { key: 1, value: "first" },
    { key: 1, value: "duplicate first" },
    { key: 2, value: "second" },
    { key: 2, value: "duplicate second" },
    { key: 1, value: "first again" },
  ];

  suite("uniqueUntilChanged", () => {
    test("accepts an Eq instance", () => {
      const next = vi.fn();

      Observable.of(1, 1, 2, 2, 1).uniqueUntilChanged(Number.Eq).subscribe(next);

      expect(next.mock.calls).toEqual([[1], [2], [1]]);
    });

    test("passes previous and current values to a binary callback", () => {
      const equals = vi.fn((previous: number, current: number) => previous === current);
      const next   = vi.fn();

      Observable.of(1, 1, 2, 2, 1).uniqueUntilChanged(equals).subscribe(next);

      expect(next.mock.calls).toEqual([[1], [2], [1]]);
      expect(equals.mock.calls).toEqual([
        [1, 1],
        [1, 2],
        [2, 2],
        [2, 1],
      ]);
    });

    test("accepts an Eq instance with a key selector", () => {
      const next = vi.fn();

      Observable.of(...values)
        .uniqueUntilChanged(Number.Eq, (value) => value.key)
        .subscribe(next);

      expect(next.mock.calls).toEqual([[values[0]], [values[2]], [values[4]]]);
    });

    test("passes previous and current keys to a binary callback", () => {
      const equals = vi.fn((previous: number, current: number) => previous === current);
      const next   = vi.fn();

      Observable.of(...values)
        .uniqueUntilChanged(equals, (value) => value.key)
        .subscribe(next);

      expect(next.mock.calls).toEqual([[values[0]], [values[2]], [values[4]]]);
      expect(equals.mock.calls).toEqual([
        [1, 1],
        [1, 2],
        [2, 2],
        [2, 1],
      ]);
    });
  });

  suite("uniqueUntilKeyChanged", () => {
    test("accepts an Eq instance", () => {
      const next = vi.fn();

      Observable.of(...values)
        .uniqueUntilKeyChanged("key", Number.Eq)
        .subscribe(next);

      expect(next.mock.calls).toEqual([[values[0]], [values[2]], [values[4]]]);
    });

    test("passes previous and current keys to a binary callback", () => {
      const equals = vi.fn((previous: number, current: number) => previous === current);
      const next   = vi.fn();

      Observable.of(...values)
        .uniqueUntilKeyChanged("key", equals)
        .subscribe(next);

      expect(next.mock.calls).toEqual([[values[0]], [values[2]], [values[4]]]);
      expect(equals.mock.calls).toEqual([
        [1, 1],
        [1, 2],
        [2, 2],
        [2, 1],
      ]);
    });
  });

  suite("scheduled", () => {
    test("curried static accepts a non-Observable ObservableInput", async () => {
      const received: Array<number> = [];

      await new Promise<void>((resolve, reject) => {
        Observable.scheduled(asyncScheduler)([1, 2]).subscribe({
          next: (value) => received.push(value),
          error: reject,
          complete: resolve,
        });
      });

      expect(received).toEqual([1, 2]);
    });
  });
});
