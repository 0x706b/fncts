import type {
  DifferentDiff,
  DiffResult,
  IdenticalDiff,
  LinesDiff,
  RecordDiff,
  SequenceDiff,
  SetDiff,
} from "./definition.js";

import { DiffResultTag } from "./definition.js";

/**
 * @@ getter fncts.DiffResult hasChanges
 */
export function hasChanges(self: DiffResult): boolean {
  switch (self._tag) {
    case DiffResultTag.Identical:
      return false;
    case DiffResultTag.Different:
      return true;
    case DiffResultTag.Lines:
      return self.ops.some((op) => op._tag !== "Keep");
    case DiffResultTag.Sequence:
      return self.ops.some(
        (op) => op._tag === "Remove" || op._tag === "Add" || (op._tag === "Change" && hasChanges(op.diff)),
      );
    case DiffResultTag.Record:
      return self.entries.some(
        (entry) =>
          entry.op._tag === "Remove" ||
          entry.op._tag === "Add" ||
          (entry.op._tag === "Change" && hasChanges(entry.op.diff)),
      );
    case DiffResultTag.Set:
      return self.ops.some((op) => op._tag !== "Keep");
  }
}

/**
 * @@ pipeable fncts.DiffResult match
 */
export function match<A, B, C, D, E, F>(cases: {
  Identical: (diff: IdenticalDiff) => A;
  Different: (diff: DifferentDiff) => B;
  Lines: (diff: LinesDiff) => C;
  Sequence: (diff: SequenceDiff) => D;
  Record: (diff: RecordDiff) => E;
  Set: (diff: SetDiff) => F;
}): (self: DiffResult) => A | B | C | D | E | F {
  return (self) => {
    switch (self._tag) {
      case DiffResultTag.Identical:
        return cases.Identical(self);
      case DiffResultTag.Different:
        return cases.Different(self);
      case DiffResultTag.Lines:
        return cases.Lines(self);
      case DiffResultTag.Sequence:
        return cases.Sequence(self);
      case DiffResultTag.Record:
        return cases.Record(self);
      case DiffResultTag.Set:
        return cases.Set(self);
    }
  };
}
