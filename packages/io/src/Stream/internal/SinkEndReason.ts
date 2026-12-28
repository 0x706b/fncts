export const enum SinkEndReasonTag {
  SinkEnd = "SinkEnd",
  ScheduleTimeout = "ScheduleTimeout",
  ScheduleEnd = "ScheduleEnd",
  UpstreamEnd = "UpstreamEnd",
}

export const SinkEndReasonTypeId = Symbol.for("fncts.io.Stream.SinkEndReason");

export class ScheduleEnd {
  readonly [SinkEndReasonTypeId]: typeof SinkEndReasonTypeId = SinkEndReasonTypeId;
  readonly _tag = SinkEndReasonTag.ScheduleEnd;
}

export class UpstreamEnd {
  readonly [SinkEndReasonTypeId]: typeof SinkEndReasonTypeId = SinkEndReasonTypeId;
  readonly _tag = SinkEndReasonTag.UpstreamEnd;
}

/**
 * @@ type fncts.io.Stream.SinkEndReason
 */
export type SinkEndReason = ScheduleEnd | UpstreamEnd;

/**
 * @@ fluent fncts.io.Stream.SinkEndReason match
 */
export function matchSinkEndReason<A, B>(
  self: SinkEndReason,
  cases: {
    ScheduleEnd: (_: ScheduleEnd) => A;
    UpstreamEnd: (_: UpstreamEnd) => B;
  },
): A | B {
  switch (self._tag) {
    case SinkEndReasonTag.ScheduleEnd:
      return cases.ScheduleEnd(self);
    case SinkEndReasonTag.UpstreamEnd:
      return cases.UpstreamEnd(self);
  }
}
