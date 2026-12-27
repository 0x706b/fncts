import type { RecordDiffEntry, RecordKeyKind, SequenceDiffOp, SetDiffOp } from "./DiffResult/definition.js";
import type { DiffComputation, DiffState, PDiffComputation } from "./env.js";

import { Diff } from "./definition.js";
import { getDiffableMethod } from "./definition.js";
import { identical, lines, record, sequence, set as setResult } from "./DiffResult/constructors.js";
import { DiffResult } from "./DiffResult/definition.js";
import { consumeBudget, withConfig } from "./env.js";
import { diffSequence } from "./lcs.js";

type Compare<A> = (expected: A, actual: A) => DiffComputation;

function withGuard<A>(a: A, b: A, comparator: object, body: () => DiffComputation): DiffComputation {
  return withConfig((config) =>
    Pure.getsPure((state: DiffState) => {
      if (state.stack.length >= config.maxDepth || state.remainingBudget < 0) {
        return Pure.succeedNow(DiffResult.different(a, b));
      }
      const remainingBudget = state.remainingBudget - 1;
      if (remainingBudget < 0) {
        return Pure.put({ ...state, remainingBudget }).map(() => DiffResult.different(a, b));
      }
      if (
        typeof a === "object" &&
        a !== null &&
        state.stack.some(([x, y, f]) => x === a && y === b && f === comparator)
      ) {
        return Pure.put({ ...state, remainingBudget }).map(() => identical(a));
      }
      const stack = state.stack;
      return Pure.put<DiffState>({ remainingBudget, stack: [...stack, [a, b, comparator]] })
        .flatMap(() => body())
        .map((result) => (result.hasChanges ? result : identical(a)))
        .zipLeft(Pure.update((s: DiffState): DiffState => ({ ...s, stack })));
    }),
  );
}

/** @@ static fncts.DiffOps make */
export function make<A>(diff: Compare<A>): Diff<A> {
  return { diff: (a, b) => withGuard(a, b, diff, () => diff(a, b)) };
}

function runChild<A>(child: Diff<A>, a: A, b: A): DiffComputation {
  return Pure.getsPure((state: DiffState) =>
    state.remainingBudget < 0 ? Pure.succeedNow(DiffResult.different(a, b)) : child.diff(a, b),
  );
}

/** @@ static fncts.DiffOps unknown */
export const unknown: Diff<unknown> = make(dispatch);

function plain(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

function dispatch(a: unknown, b: unknown): DiffComputation {
  if (Object.is(a, b)) {
    return Pure.succeedNow(identical(a));
  }
  if (typeof a === "object" && a !== null) {
    const method = getDiffableMethod(a);
    if (method) {
      return method.call(a, b);
    }
  }
  if (typeof a === "string" && typeof b === "string" && (a.includes("\n") || b.includes("\n"))) {
    return compareLines(a, b);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return diffIterable(a, b);
  }
  if (a instanceof Map && b instanceof Map) {
    return diffMapEntries(a, b, { open: "Map {" });
  }
  if (a instanceof Set && b instanceof Set) {
    return diffSetEntries(a, b, { open: "Set {" });
  }
  if (plain(a) && plain(b)) {
    return compareProperties(a, b);
  }
  return Pure.succeedNow(DiffResult.different(a, b));
}

export function compareLines(
  a: string,
  b: string,
  options?: { readonly escapeBackslashes?: boolean },
): DiffComputation {
  if (a === b) {
    return Pure.succeedNow(identical(a));
  }
  return diffSequence(a.split("\n"), b.split("\n"), (x, y) => Pure.succeedNow(x === y)).map((ops) =>
    lines(
      ops.map(({ _tag, value }) => ({ _tag, line: value })),
      options,
    ),
  );
}

/** @@ static fncts.DiffOps string */
export const string: Diff<string> = make(compareLines);

interface Container {
  readonly label?: string;
  readonly open?: string;
  readonly close?: string;
}

function change(value: unknown, diff: DiffResult): SequenceDiffOp {
  return diff.hasChanges ? { _tag: "Change", diff } : { _tag: "Keep", value };
}

function compareEntries<A>(
  values: Iterable<A>,
  expected: unknown,
  actual: unknown,
  visit: (value: A) => PDiffComputation<void>,
  finish: () => DiffResult,
): DiffComputation {
  const iterator = values[Symbol.iterator]();
  function next(): DiffComputation {
    return Pure.getsPure((state: DiffState) => {
      if (state.remainingBudget < 0) {
        iterator.return?.();
        return Pure.succeedNow(DiffResult.different(expected, actual));
      }
      const entry = iterator.next();
      if (entry.done) {
        return Pure.succeedNow(finish());
      }
      return consumeBudget().flatMap((ok) => (ok ? visit(entry.value).flatMap(next) : next()));
    });
  }
  return next();
}

export function diffIterable<A>(
  expected: Iterable<A>,
  actual: Iterable<A>,
  { label, open = "[", close = "]", elementDiff }: Container & { readonly elementDiff?: Diff<A> } = {},
): DiffComputation {
  const compare = (a: A, b: A) => runChild(elementDiff ?? unknown, a, b);
  return Pure.defer(() =>
    diffSequence(Array.from(expected), Array.from(actual), (a, b) =>
      !elementDiff && Object.is(a, b) ? Pure.succeedNow(true) : compare(a, b).map((r) => !r.hasChanges),
    ),
  ).flatMap((edits) => {
    const ops: SequenceDiffOp[] = [];
    let i          = 0;
    let removed    = 0;
    let endRemoved = 0;
    function next(): DiffComputation {
      return Pure.getsPure((state: DiffState) => {
        if (state.remainingBudget < 0) {
          return Pure.succeedNow(sequence(label, open, close, edits));
        }
        while (removed < endRemoved || i < edits.length) {
          // LCS emits each replacement hunk as all removals followed by all additions.
          if (removed < endRemoved) {
            const before = edits[removed++]!;
            const after  = edits[i];
            if (after?._tag === "Add") {
              i++;
              return compare(before.value, after.value).flatMap((nested) => {
                ops.push(change(before.value, nested));
                return next();
              });
            }
            ops.push(before);
          } else if (edits[i]!._tag === "Remove") {
            removed = i;
            while (edits[i]?._tag === "Remove") {
              i++;
            }
            endRemoved = i;
          } else {
            ops.push(edits[i++]!);
          }
        }
        return Pure.succeedNow(sequence(label, open, close, ops));
      });
    }
    return next();
  });
}

/** @@ static fncts.DiffOps array */
export function array<A>(elementDiff?: Diff<A>): Diff<ReadonlyArray<A>> {
  return make((a, b) => diffIterable(a, b, { elementDiff }));
}

/** @@ static fncts.DiffOps iterable */
export function iterable<A>(
  label: string | undefined,
  open: string,
  close: string,
  elementDiff?: Diff<A>,
): Diff<Iterable<A>> {
  return make((a, b) => diffIterable(a, b, { label, open, close, elementDiff }));
}

function enumerableKeys(value: object) {
  return Reflect.ownKeys(value).filter((key) => Object.prototype.propertyIsEnumerable.call(value, key));
}

function compareProperties(
  a: Record<PropertyKey, unknown>,
  b: Record<PropertyKey, unknown>,
  fields?: Record<PropertyKey, Diff<any>>,
  label?: string,
): DiffComputation {
  const keys = fields ? enumerableKeys(fields) : new Set([...enumerableKeys(a), ...enumerableKeys(b)]);
  const entries: RecordDiffEntry[] = [];
  return compareEntries(
    keys,
    a,
    b,
    (key) => {
      function emit(op: SequenceDiffOp) {
        return Pure.succeed(() => {
          entries.push({ key, keyKind: "property", op });
        });
      }
      if (fields) {
        const x = a[key];
        return runChild(fields[key]!, x, b[key]).flatMap((nested) => emit(change(x, nested)));
      }
      const left  = Object.getOwnPropertyDescriptor(a, key);
      const right = Object.getOwnPropertyDescriptor(b, key);
      const x     = propertyValue(left);
      const y     = propertyValue(right);
      if (!left?.enumerable) {
        return emit({ _tag: "Add", value: y });
      }
      if (!right?.enumerable) {
        return emit({ _tag: "Remove", value: x });
      }
      if (!("value" in left && "value" in right)) {
        const same = !("value" in left || "value" in right) && left.get === right.get && left.set === right.set;
        return emit(change(x, same ? DiffResult.identical(x) : DiffResult.different(x, y)));
      }
      return runChild(unknown, x, y).flatMap((nested) => emit(change(x, nested)));
    },
    () => record(label, "{", "}", entries),
  );
}

// Structural inspection must not execute arbitrary accessors.
function propertyValue(descriptor?: PropertyDescriptor): unknown {
  if (!descriptor || "value" in descriptor) {
    return descriptor?.value;
  }
  return { get: descriptor.get, set: descriptor.set };
}

/** @@ static fncts.DiffOps struct */
export function struct<A extends Record<string, any>>(
  fields: { readonly [K in keyof A]: Diff<A[K]> },
  label?: string,
): Diff<A> {
  return make((a, b) => compareProperties(a, b, fields, label));
}

// Native Map lookup uses SameValueZero. Custom equality consumes matches in iteration order.
function matcher<A>(values: A[], equals?: (a: A, b: A) => boolean, hash?: (a: A) => number, keyDiff?: Diff<A>) {
  const unmatched = new Set(values.keys());
  const indices   = equals || keyDiff ? undefined : new Map(values.map((value, index) => [value, index] as const));
  const buckets   = new Map<number, number[]>();
  if (hash) {
    values.forEach((value, index) => {
      const h      = hash(value);
      const bucket = buckets.get(h);
      if (bucket) {
        bucket.push(index);
      } else {
        buckets.set(h, [index]);
      }
    });
  }
  function take(value: A): PDiffComputation<number | undefined> {
    if (indices) {
      const i = indices.get(value);
      return Pure.succeedNow(i !== undefined && unmatched.delete(i) ? i : undefined);
    }
    const candidates = hash ? (buckets.get(hash(value)) ?? []) : unmatched;
    const iterator   = candidates[Symbol.iterator]();
    function next(): PDiffComputation<number | undefined> {
      return Pure.getsPure((state: DiffState) => {
        if (state.remainingBudget < 0) {
          return Pure.succeedNow(undefined);
        }
        let entry = iterator.next();
        while (!entry.done && !unmatched.has(entry.value)) {
          entry = iterator.next();
        }
        if (entry.done) {
          return Pure.succeedNow(undefined);
        }
        const i = entry.value;
        return consumeBudget().flatMap((ok) => {
          if (!ok) {
            return Pure.succeedNow(undefined);
          }
          const equal = keyDiff
            ? runChild(keyDiff, value, values[i]!).map((r) => !r.hasChanges)
            : Pure.succeedNow(equals!(value, values[i]!));
          return equal.flatMap((matched) => {
            if (!matched) {
              return next();
            }
            unmatched.delete(i);
            return Pure.succeedNow(i);
          });
        });
      });
    }
    return next();
  }
  return { take, unmatched };
}

interface MapOptions<K, V> extends Container {
  readonly keyKind?: RecordKeyKind;
  readonly keyEquals?: (a: K, b: K) => boolean;
  readonly hash?: (a: K) => number;
  readonly keyDiff?: Diff<K>;
  readonly valueDiff?: Diff<V>;
}

export function diffMapEntries<K, V>(
  expected: Iterable<readonly [K, V]>,
  actual: Iterable<readonly [K, V]>,
  { label, open = "{", close = "}", keyKind = "value", keyDiff, keyEquals, hash, valueDiff }: MapOptions<K, V> = {},
): DiffComputation {
  return Pure.defer(() => {
    const right   = Array.from(actual);
    const matches = matcher(
      right.map(([key]) => key),
      keyEquals,
      hash,
      keyDiff,
    );
    const entries: RecordDiffEntry[] = [];
    return compareEntries(
      expected,
      expected,
      actual,
      ([key, value]) =>
        matches.take(key).flatMap((i) => {
          if (i === undefined) {
            entries.push({ key, keyKind, op: { _tag: "Remove", value } });
            return Pure.succeedNow(undefined);
          }
          return runChild(valueDiff ?? unknown, value, right[i]![1]).map((nested) => {
            entries.push({ key, keyKind, op: change(value, nested) });
          });
        }),
      () => {
        for (const i of matches.unmatched) {
          const [key, value] = right[i]!;
          entries.push({ key, keyKind, op: { _tag: "Add", value } });
        }
        return record(label, open, close, entries);
      },
    );
  });
}

/** @@ static fncts.DiffOps map */
export function map<K, V>(keyDiff?: Diff<K>, valueDiff?: Diff<V>): Diff<Map<K, V>> {
  return Diff.make((a, b) => diffMapEntries(a, b, { open: "Map {", keyDiff, valueDiff }));
}

export function diffSetEntries<A>(
  expected: Iterable<A>,
  actual: Iterable<A>,
  {
    label,
    open = "{",
    close = "}",
    equals,
    hash,
  }: Container & {
    readonly equals?: (a: A, b: A) => boolean;
    readonly hash?: (a: A) => number;
  } = {},
): DiffComputation {
  return Pure.defer(() => {
    const right            = Array.from(actual);
    const matches          = matcher(right, equals, hash);
    const ops: SetDiffOp[] = [];
    return compareEntries(
      expected,
      expected,
      actual,
      (value) =>
        matches.take(value).map((i) => {
          ops.push({ _tag: i === undefined ? "Remove" : "Keep", value });
        }),
      () => {
        for (const i of matches.unmatched) {
          ops.push({ _tag: "Add", value: right[i]! });
        }
        return setResult(label, open, close, ops);
      },
    );
  });
}

/** @@ static fncts.DiffOps set */
export function set<A>(equals?: (a: A, b: A) => boolean): Diff<Set<A>> {
  return make((a, b) => diffSetEntries(a, b, { open: "Set {", equals }));
}

/** @@ pipeable fncts.Diff contramap */
export function contramap<A, B>(f: (b: B) => A) {
  return (self: Diff<A>): Diff<B> => make((a, b) => runChild(self, f(a), f(b)));
}
