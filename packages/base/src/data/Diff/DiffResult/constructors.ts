import type { DiffResult, LineDiffOp, RecordDiffEntry, SequenceDiffOp, SetDiffOp } from "./definition.js";

import { DiffResultTag } from "./definition.js";

/**
 * @@ static fncts.DiffResultOps identical
 */
export function identical(value: unknown): DiffResult {
  return { _tag: DiffResultTag.Identical, value };
}

/**
 * @@ static fncts.DiffResultOps different
 */
export function different(expected: unknown, actual: unknown): DiffResult {
  return { _tag: DiffResultTag.Different, expected, actual };
}

/**
 * @@ static fncts.DiffResultOps lines
 */
export function lines(ops: ReadonlyArray<LineDiffOp>, options?: { readonly escapeBackslashes?: boolean }): DiffResult {
  return { _tag: DiffResultTag.Lines, ops, ...options };
}

/**
 * @@ static fncts.DiffResultOps sequence
 */
export function sequence(
  label: string | undefined,
  open: string,
  close: string,
  ops: ReadonlyArray<SequenceDiffOp>,
): DiffResult {
  return { _tag: DiffResultTag.Sequence, label, open, close, ops };
}

/**
 * @@ static fncts.DiffResultOps record
 */
export function record(
  label: string | undefined,
  open: string,
  close: string,
  entries: ReadonlyArray<RecordDiffEntry>,
): DiffResult {
  return { _tag: DiffResultTag.Record, label, open, close, entries };
}

/**
 * @@ static fncts.DiffResultOps set
 */
export function set(label: string | undefined, open: string, close: string, ops: ReadonlyArray<SetDiffOp>): DiffResult {
  return { _tag: DiffResultTag.Set, label, open, close, ops };
}
