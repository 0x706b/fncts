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

  suite("from (cross-copy)", () => {
    test("preserves reference identity across loaded Observable copies and delivers synchronous burst before completion", async () => {
      vi.resetModules();
      const foreignMod        = await import("@fncts/observable/Observable/definition");
      const ForeignObservable = foreignMod.Observable;

      expect(ForeignObservable).not.toBe(Observable);

      const foreign = new ForeignObservable<never, never, number | undefined>((subscriber) => {
        subscriber.next(1);
        subscriber.next(undefined);
        subscriber.next(3);
        subscriber.complete();
      });

      expect(foreign instanceof Observable).toBe(false);

      const converted = Observable.from(foreign as any);
      expect(converted).toBe(foreign);

      const iter = converted[Symbol.asyncIterator]();
      expect(await iter.next()).toEqual({ done: false, value: 1 });
      expect(await iter.next()).toEqual({ done: false, value: undefined });
      expect(await iter.next()).toEqual({ done: false, value: 3 });
      expect(await iter.next()).toEqual({ done: true, value: undefined });
    });
  });

  suite("asyncIterator", () => {
    test("delivers queued values in order before rejecting with original cause", async () => {
      const cause = Cause.fail("boom");
      const obs   = new Observable<never, string, number | undefined>((subscriber) => {
        subscriber.next(1);
        subscriber.next(undefined);
        subscriber.next(2);
        subscriber.error(cause);
      });

      const iter = obs[Symbol.asyncIterator]();
      expect(await iter.next()).toEqual({ done: false, value: 1 });
      expect(await iter.next()).toEqual({ done: false, value: undefined });
      expect(await iter.next()).toEqual({ done: false, value: 2 });
      await expect(iter.next()).rejects.toBe(cause);
    });

    test("completes immediately when empty", async () => {
      const obs = new Observable<never, never, number>((subscriber) => {
        subscriber.complete();
      });

      const iter = obs[Symbol.asyncIterator]();
      expect(await iter.next()).toEqual({ done: true, value: undefined });
    });

    test("resolves a waiting read immediately on completion without a value", async () => {
      let complete!: () => void;

      const obs = new Observable<never, never, number>((subscriber) => {
        complete = () => subscriber.complete();
      });

      const iter    = obs[Symbol.asyncIterator]();
      const pending = iter.next();
      complete();
      expect(await pending).toEqual({ done: true, value: undefined });
    });

    test("rejects a waiting read with the original cause", async () => {
      const cause = Cause.fail("err");

      let fail!: (c: Cause<string>) => void;

      const obs = new Observable<never, string, number>((subscriber) => {
        fail = (c) => subscriber.error(c);
      });

      const iter    = obs[Symbol.asyncIterator]();
      const pending = iter.next();
      fail(cause);
      await expect(pending).rejects.toBe(cause);
    });

    test("resolves a waiting read with first value, queues second, then rejects with original cause on synchronous burst", async () => {
      const cause = Cause.fail("burst-err");

      let emit!: (a: number) => void;
      let fail!: (c: Cause<string>) => void;

      const obs = new Observable<never, string, number>((subscriber) => {
        emit = (a) => subscriber.next(a);
        fail = (c) => subscriber.error(c);
      });

      const iter    = obs[Symbol.asyncIterator]();
      const pending = iter.next();
      emit(10);
      emit(20);
      fail(cause);

      expect(await pending).toEqual({ done: false, value: 10 });
      expect(await iter.next()).toEqual({ done: false, value: 20 });
      await expect(iter.next()).rejects.toBe(cause);
    });
  });
});
