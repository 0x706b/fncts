export const enum DiffResultTag {
  Identical = "Identical",
  Different = "Different",
  Lines = "Lines",
  Sequence = "Sequence",
  Record = "Record",
  Set = "Set",
}

export interface KeepLine {
  readonly _tag: "Keep";
  readonly line: string;
}

export interface RemoveLine {
  readonly _tag: "Remove";
  readonly line: string;
}

export interface AddLine {
  readonly _tag: "Add";
  readonly line: string;
}

export type LineDiffOp = KeepLine | RemoveLine | AddLine;

export interface KeepValue {
  readonly _tag: "Keep";
  readonly value: unknown;
}

export interface RemoveValue {
  readonly _tag: "Remove";
  readonly value: unknown;
}

export interface AddValue {
  readonly _tag: "Add";
  readonly value: unknown;
}

export interface ChangeDiff {
  readonly _tag: "Change";
  readonly diff: DiffResult;
}

export type SetDiffOp = KeepValue | RemoveValue | AddValue;

export type SequenceDiffOp = KeepValue | RemoveValue | AddValue | ChangeDiff;

export type RecordDiffOp = SequenceDiffOp;

export type RecordKeyKind = "property" | "value";

export interface RecordDiffEntry {
  readonly key: unknown;
  readonly keyKind?: RecordKeyKind;
  readonly op: RecordDiffOp;
}

export interface IdenticalDiff {
  readonly _tag: DiffResultTag.Identical;
  readonly value: unknown;
}

export interface DifferentDiff {
  readonly _tag: DiffResultTag.Different;
  readonly expected: unknown;
  readonly actual: unknown;
}

export interface LinesDiff {
  readonly _tag: DiffResultTag.Lines;
  readonly ops: ReadonlyArray<LineDiffOp>;
  readonly escapeBackslashes?: boolean;
}

export interface SequenceDiff {
  readonly _tag: DiffResultTag.Sequence;
  readonly label: string | undefined;
  readonly open: string;
  readonly close: string;
  readonly ops: ReadonlyArray<SequenceDiffOp>;
}

export interface RecordDiff {
  readonly _tag: DiffResultTag.Record;
  readonly label: string | undefined;
  readonly open: string;
  readonly close: string;
  readonly entries: ReadonlyArray<RecordDiffEntry>;
}

export interface SetDiff {
  readonly _tag: DiffResultTag.Set;
  readonly label: string | undefined;
  readonly open: string;
  readonly close: string;
  readonly ops: ReadonlyArray<SetDiffOp>;
}

/**
 * @@ type fncts.DiffResult
 * @@ companion fncts.DiffResultOps
 */
export type DiffResult = IdenticalDiff | DifferentDiff | LinesDiff | SequenceDiff | RecordDiff | SetDiff;

/**
 * @@ type fncts.DiffResultOps
 */
export interface DiffResultOps {}

export const DiffResult: DiffResultOps = {};

/**
 * @@ fluent fncts.DiffResult isIdentical
 */
export function isIdentical(self: DiffResult): self is IdenticalDiff {
  return self._tag === DiffResultTag.Identical;
}

/**
 * @@ fluent fncts.DiffResult isDifferent
 */
export function isDifferent(self: DiffResult): self is DifferentDiff {
  return self._tag === DiffResultTag.Different;
}

/**
 * @@ fluent fncts.DiffResult isLines
 */
export function isLines(self: DiffResult): self is LinesDiff {
  return self._tag === DiffResultTag.Lines;
}

/**
 * @@ fluent fncts.DiffResult isSequence
 */
export function isSequence(self: DiffResult): self is SequenceDiff {
  return self._tag === DiffResultTag.Sequence;
}

/**
 * @@ fluent fncts.DiffResult isRecord
 */
export function isRecord(self: DiffResult): self is RecordDiff {
  return self._tag === DiffResultTag.Record;
}

/**
 * @@ fluent fncts.DiffResult isSet
 */
export function isSet(self: DiffResult): self is SetDiff {
  return self._tag === DiffResultTag.Set;
}
