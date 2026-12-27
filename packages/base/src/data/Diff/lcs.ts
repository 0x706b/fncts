import type { DiffState, PDiffComputation } from "./env.js";
import type { Primitive, SucceedNow } from "@fncts/base/control/Pure/definition";

import { getsPure, put } from "@fncts/base/control/Pure/core";
import { PureTag } from "@fncts/base/control/Pure/definition";

import { withConfig } from "./env.js";

export interface KeepOp<A> {
  readonly _tag: "Keep";
  readonly value: A;
}

export interface RemoveOp<A> {
  readonly _tag: "Remove";
  readonly value: A;
}

export interface AddOp<A> {
  readonly _tag: "Add";
  readonly value: A;
}

export type DiffOp<A> = KeepOp<A> | RemoveOp<A> | AddOp<A>;

const enum Step {
  Keep,
  Remove,
  Add,
}

// Store directions so backtracking never repeats a comparison or spends more budget.
function* buildSteps(
  n: number,
  m: number,
  offset: number,
): Generator<readonly [number, number], Uint8Array | undefined, boolean | undefined> {
  const steps   = new Uint8Array(n * m);
  const lengths = new Uint32Array(m + 1);
  for (let i = n - 1; i >= 0; i--) {
    let diagonal = 0;
    for (let j = m - 1; j >= 0; j--) {
      const equal = yield [offset + i, offset + j];
      if (equal === undefined) {
        return undefined;
      }

      const below = lengths[j]!;
      const right = lengths[j + 1]!;
      if (equal) {
        steps[i * m + j] = Step.Keep;
        lengths[j]       = diagonal + 1;
      } else if (below >= right) {
        steps[i * m + j] = Step.Remove;
      } else {
        steps[i * m + j] = Step.Add;
        lengths[j]       = right;
      }
      diagonal = below;
    }
  }
  return steps;
}

export function diffSequence<A>(
  expected: ReadonlyArray<A>,
  actual: ReadonlyArray<A>,
  equals: (a: A, b: A) => PDiffComputation<boolean>,
  maxMatrixSize?: number,
): PDiffComputation<ReadonlyArray<DiffOp<A>>> {
  return withConfig((config) =>
    getsPure((initial: DiffState) => {
      let state   = initial;
      const edits = computeEdits(expected, actual, maxMatrixSize ?? config.maxLcsMatrix, () => state.remainingBudget);
      // Batch immediate comparisons; resume effectful comparisons on the caller's Pure stack.
      function resume(equal?: boolean): PDiffComputation<ReadonlyArray<DiffOp<A>>> {
        let step = edits.next(equal);
        while (!step.done) {
          const [i, j] = step.value;
          state        = { ...state, remainingBudget: state.remainingBudget - 1 };
          if (state.remainingBudget < 0) {
            step = edits.next(undefined);
            continue;
          }
          const comparison = equals(expected[i]!, actual[j]!);
          const op         = comparison as Primitive;
          if (op._tag === PureTag.SucceedNow) {
            step = edits.next((op as SucceedNow).i0 as boolean);
            continue;
          }
          return put(state)
            .zipRight(comparison)
            .flatMap((matched) =>
              getsPure((next: DiffState) => {
                state = next;
                return resume(state.remainingBudget < 0 ? undefined : matched);
              }),
            );
        }
        const ops = step.value;
        return put(state).map(() => ops);
      }
      return resume();
    }),
  );
}

function* computeEdits<A>(
  expected: ReadonlyArray<A>,
  actual: ReadonlyArray<A>,
  maxMatrixSize: number,
  remaining: () => number,
): Generator<readonly [number, number], ReadonlyArray<DiffOp<A>>, boolean | undefined> {
  let prefix   = 0;
  let end      = expected.length;
  let otherEnd = actual.length;

  const ops: DiffOp<A>[] = [];
  while (prefix < end && prefix < otherEnd && (yield [prefix, prefix])) {
    ops.push({ _tag: "Keep", value: expected[prefix++]! });
  }
  while (remaining() >= 0 && prefix < end && prefix < otherEnd && (yield [end - 1, otherEnd - 1])) {
    end--;
    otherEnd--;
  }

  const n    = end - prefix;
  const m    = otherEnd - prefix;
  const size = n * m;
  let i      = prefix;
  let j      = prefix;
  if (size > 0 && size <= maxMatrixSize && remaining() >= size) {
    const steps = yield* buildSteps(n, m, prefix);
    while (steps && i < end && j < otherEnd) {
      switch (steps[(i - prefix) * m + j - prefix]) {
        case Step.Keep:
          ops.push({ _tag: "Keep", value: expected[i++]! });
          j++;
          break;
        case Step.Remove:
          ops.push({ _tag: "Remove", value: expected[i++]! });
          break;
        case Step.Add:
          ops.push({ _tag: "Add", value: actual[j++]! });
          break;
      }
    }
  }

  while (i < end) {
    ops.push({ _tag: "Remove", value: expected[i++]! });
  }
  while (j < otherEnd) {
    ops.push({ _tag: "Add", value: actual[j++]! });
  }
  while (i < expected.length) {
    ops.push({ _tag: "Keep", value: expected[i++]! });
  }
  return ops;
}
