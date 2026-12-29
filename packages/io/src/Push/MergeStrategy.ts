import type { Push } from "./definition.js";

import { withBuffers } from "./IndexedBuffer.js";
import { Sink } from "./Sink.js";

export interface MergeStrategy {
  runMerge<Ps extends ReadonlyArray<Push<any, any, any>>, R>(
    ps: Ps,
    sink: Push.Sink<R, any, any>,
  ): IO<R | Push.EnvironmentOf<Ps[number]>, never, void>;
}

export class Unordered implements MergeStrategy {
  constructor(readonly executionStrategy: ExecutionStrategy) {}

  runMerge<Ps extends ReadonlyArray<Push<any, any, any>>, R>(
    ps: Ps,
    sink: Push.Sink<R, any, any>,
  ): IO<R | Push.EnvironmentOf<Ps[number]>, never, void> {
    const safeSink = Sink.unsafeMake(
      (value) => sink.onSuccess(value),
      (cause) => (cause.isInterruptedOnly ? IO.unit : sink.onFailure(cause)),
    );
    return IO.foreachExecDiscard(ps, this.executionStrategy, (p) => p.run(safeSink));
  }
}

export class Ordered implements MergeStrategy {
  constructor(readonly executionStrategy: ExecutionStrategy) {}

  runMerge<Ps extends ReadonlyArray<Push<any, any, any>>, R>(
    ps: Ps,
    sink: Push.Sink<R, any, any>,
  ): IO<R | Push.EnvironmentOf<Ps[number]>, never, void> {
    return IO.fiberIdWith((fiberId) => {
      const buffers = withBuffers(ps.length, sink, fiberId);
      return IO.foreachWithIndexDiscardExec(ps, this.executionStrategy, (index, p) =>
        p
          .run(
            Sink.unsafeMake(
              (value) => buffers.onSuccess(index, value),
              (cause) => (cause.isInterruptedOnly ? buffers.onEnd(index) : sink.onFailure(cause)),
            ),
          )
          .onExit(() => buffers.onEnd(index)),
      ).onInterrupt(() => buffers.discard);
    });
  }
}

export class Concat implements MergeStrategy {
  runMerge<Ps extends ReadonlyArray<Push<any, any, any>>, R>(
    ps: Ps,
    sink: Push.Sink<R, any, any>,
  ): IO<R | Push.EnvironmentOf<Ps[number]>, never, void> {
    return IO.foreachDiscard(ps, (p) => p.run(sink));
  }
}
