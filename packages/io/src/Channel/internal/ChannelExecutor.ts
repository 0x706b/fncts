import type { ChildExecutorDecision } from "@fncts/io/Channel/ChildExecutorDecision";
import type { BracketOut, Continuation, ContinuationFinalizer, Ensuring } from "@fncts/io/Channel/definition";
import type { ChannelState } from "@fncts/io/Channel/internal/ChannelState";
import type { UpstreamPullStrategy } from "@fncts/io/Channel/UpstreamPullStrategy";

import { Queue } from "@fncts/base/collection/immutable/Queue";
import { identity } from "@fncts/base/data/function";
import { ChannelPrimitive, ChannelTag, concrete, concreteContinuation } from "@fncts/io/Channel/definition";
import * as State from "@fncts/io/Channel/internal/ChannelState";
import { UpstreamPullRequest } from "@fncts/io/Channel/UpstreamPullRequest";

type ErasedChannel<R> = Channel<R, unknown, unknown, unknown, unknown, unknown, unknown>;
export type ErasedExecutor<R> = ChannelExecutor<R, unknown, unknown, unknown, unknown, unknown, unknown>;
type ErasedContinuation<R> = Continuation<R, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown>;

type Finalizer = (exit: Exit<unknown, unknown>) => URIO<any, any>;

const NO_DONE = Symbol("NO_DONE");

/*
 * -------------------------------------------------------------------------------------------------
 * SubexecutorStack
 * -------------------------------------------------------------------------------------------------
 */
type Subexecutor<R> = PullFromUpstream<R> | PullFromChild<R> | DrainChildExecutors<R> | Emit<R>;
const enum SubexecutorStackTag {
  PullFromUpstream = "PullFromUpstream",
  PullFromChild = "PullFromChild",
  DrainChildExecutors = "DrainChildExecutors",
  Emit = "Emit",
}

function combineFinalizers<R>(
  first: URIO<R, unknown> | null,
  second: URIO<R, unknown> | null,
): URIO<R, unknown> | null {
  if (first === null) {
    return second;
  } else if (second === null) {
    return first;
  } else {
    return first.result.zipWith(second.result, (a, b) => a.zipRight(b)).flatMap(IO.fromExitNow);
  }
}

function closeSubexecutorQueue<R>(
  upstreamExecutor: ErasedExecutor<R>,
  activeChildExecutors: Queue<PullFromChild<R> | null>,
  ex: Exit<unknown, unknown>,
): URIO<R, unknown> | null {
  const fin1 = upstreamExecutor.close(ex);
  const fins = activeChildExecutors
    .map((child) => (child !== null ? child.childExecutor.close(ex) : null))
    .enqueue(fin1);

  const finalizer = fins.foldLeft(
    null as URIO<R, Exit<never, any>> | null,
    (acc, next): URIO<R, Exit<never, any>> | null => {
      if (acc === null) {
        if (next === null) {
          return null;
        } else {
          return next.result;
        }
      } else {
        if (next === null) {
          return acc;
        } else {
          return acc.zipWith(next.result, (a, b) => a.zipRight(b));
        }
      }
    },
  );
  if (finalizer) {
    return finalizer.flatMap(IO.fromExitNow);
  } else {
    return null;
  }
}

class PullFromUpstream<R> {
  readonly _tag = SubexecutorStackTag.PullFromUpstream;
  constructor(
    readonly upstreamExecutor: ErasedExecutor<R>,
    readonly createChild: (_: unknown) => ErasedChannel<R>,
    readonly lastDone: unknown,
    readonly activeChildExecutors: Queue<PullFromChild<R> | null>,
    readonly combineChildResults: (x: unknown, y: unknown) => unknown,
    readonly combineWithChildResult: (x: unknown, y: unknown) => unknown,
    readonly onPull: (_: UpstreamPullRequest<unknown>) => UpstreamPullStrategy<unknown>,
    readonly onEmit: (_: unknown) => ChildExecutorDecision,
  ) {}
  close(ex: Exit<unknown, unknown>): URIO<R, unknown> | null {
    return closeSubexecutorQueue(this.upstreamExecutor, this.activeChildExecutors, ex);
  }

  enqueuePullFromChild(child: PullFromChild<R>): Subexecutor<R> {
    return new PullFromUpstream(
      this.upstreamExecutor,
      this.createChild,
      this.lastDone,
      this.activeChildExecutors.enqueue(child),
      this.combineChildResults,
      this.combineWithChildResult,
      this.onPull,
      this.onEmit,
    );
  }
}

class PullFromChild<R> {
  readonly _tag = SubexecutorStackTag.PullFromChild;
  constructor(
    readonly childExecutor: ErasedExecutor<R>,
    readonly parentSubexecutor: Subexecutor<R>,
    readonly onEmit: (_: unknown) => ChildExecutorDecision,
  ) {}

  close(ex: Exit<unknown, unknown>): URIO<R, unknown> | null {
    return combineFinalizers(this.childExecutor.close(ex), this.parentSubexecutor.close(ex));
  }

  enqueuePullFromChild(_child: PullFromChild<R>): Subexecutor<R> {
    return this;
  }
}

class DrainChildExecutors<R> {
  readonly _tag = SubexecutorStackTag.DrainChildExecutors;
  constructor(
    readonly upstreamExecutor: ErasedExecutor<R>,
    readonly lastDone: any,
    readonly activeChildExecutors: Queue<PullFromChild<R> | null>,
    readonly upstreamDone: Exit<unknown, unknown>,
    readonly combineChildResults: (x: unknown, y: unknown) => unknown,
    readonly combineWithChildResult: (x: unknown, y: unknown) => unknown,
    readonly onPull: (_: UpstreamPullRequest<unknown>) => UpstreamPullStrategy<unknown>,
  ) {}

  close(ex: Exit<unknown, unknown>): URIO<R, unknown> | null {
    return closeSubexecutorQueue(this.upstreamExecutor, this.activeChildExecutors, ex);
  }

  enqueuePullFromChild(child: PullFromChild<R>): Subexecutor<R> {
    return new DrainChildExecutors(
      this.upstreamExecutor,
      this.lastDone,
      this.activeChildExecutors.enqueue(child),
      this.upstreamDone,
      this.combineChildResults,
      this.combineWithChildResult,
      this.onPull,
    );
  }
}

class Emit<R> {
  readonly _tag = SubexecutorStackTag.Emit;
  constructor(
    readonly value: unknown,
    readonly next: Subexecutor<R> | null,
  ) {}
  close(ex: Exit<unknown, unknown>): URIO<R, unknown> | null {
    return this.next !== null ? this.next.close(ex) : null;
  }

  enqueuePullFromChild(_child: PullFromChild<R>): Subexecutor<R> {
    return this;
  }
}

/*
 * -------------------------------------------------------------------------------------------------
 * ChannelExecutor
 * -------------------------------------------------------------------------------------------------
 */
export function readUpstream<R, E, A, E1>(
  r: State.Read<R, E>,
  cont: () => IO<R, E1, A>,
  onFailure: (cause: Cause<E>) => IO<R, E1, A>,
): IO<R, E1, A> {
  const readStack: Array<State.Read<any, any>> = [r];
  let resume: IO<R, E1, A> | undefined;
  const finish = (effect: IO<any, any, void> | null): IO<R, E1, A> => {
    if (effect !== null) {
      return effect.matchCauseIO(onFailure, readStack.length === 0 ? cont : read);
    }
    return readStack.length === 0 ? IO.defer(cont) : (resume ??= IO.defer(read));
  };
  const read = (): IO<R, E1, A> => {
    const current = readStack.pop()!;
    if (current.upstream === null) {
      return IO.defer(cont);
    }
    const state = current.upstream.run();
    switch (state._tag) {
      case State.ChannelStateTag.Emit: {
        return finish(current.onEmit(current.upstream.getEmit()));
      }
      case State.ChannelStateTag.Done: {
        return finish(current.onDone(current.upstream.getDone()));
      }
      case State.ChannelStateTag.Effect: {
        return current.onEffect(state.io as IO<unknown, never, void>).matchCauseIO(
          (cause) => finish(current.onDone(Exit.failCause(cause))),
          () => {
            readStack.push(current);
            return read();
          },
        );
      }
      case State.ChannelStateTag.Read: {
        readStack.push(current, state);
        return (resume ??= IO.defer(read));
      }
    }
  };
  return read();
}

export class ChannelExecutor<Env, InErr, InElem, InDone, OutErr, OutElem, OutDone> {
  private input: ErasedExecutor<Env> | null              = null;
  private inProgressFinalizer: URIO<Env, unknown> | null = null;
  private activeSubexecutor: Subexecutor<Env> | null     = null;
  private doneStack: List<ErasedContinuation<Env>>       = Nil();
  private done: Exit<unknown, unknown> | null            = null;
  private cancelled: Exit<OutErr, OutDone> | null        = null;
  private emitted: unknown | null;
  private currentChannel: ErasedChannel<Env> | null;
  private closeLastSubstream: URIO<Env, unknown> | null = null;

  constructor(
    initialChannel: () => Channel<Env, InErr, InElem, InDone, OutErr, OutElem, OutDone>,
    private providedEnv: Environment<unknown> | null,
    private executeCloseLastSubstream: (_: URIO<Env, unknown>) => URIO<Env, unknown>,
  ) {
    try {
      this.currentChannel = initialChannel() as ErasedChannel<Env>;
    } catch (e) {
      this.currentChannel = Channel.failCauseNow(Cause.halt(e)) as ErasedChannel<Env>;
    }
  }

  getDone() {
    return this.done as Exit<OutErr, OutDone>;
  }

  getEmit() {
    return this.emitted as OutElem;
  }

  cancelWith(exit: Exit<OutErr, OutDone>) {
    this.cancelled = exit;
  }

  run(): ChannelState<Env, OutErr> {
    let result: ChannelState<Env, unknown> | null = null;

    while (result === null) {
      if (this.cancelled !== null) {
        result = this.processCancellation();
      } else if (this.activeSubexecutor !== null) {
        result = this.runSubexecutor();
      } else {
        if (this.currentChannel === null) {
          return State._Done;
        } else {
          try {
            concrete(this.currentChannel);
            const currentChannel = this.currentChannel;

            switch (currentChannel._tag) {
              case ChannelTag.Bridge: {
                this.currentChannel = currentChannel.i1;
                if (this.input !== null) {
                  const inputExecutor = this.input;
                  this.input          = null;
                  const drainer: URIO<Env, unknown> = currentChannel.i0.awaitRead.zipRight(
                    IO.defer(() => {
                      const state = inputExecutor.run();

                      switch (state._tag) {
                        case State.ChannelStateTag.Done: {
                          const done = inputExecutor.getDone();
                          return done.match(
                            (cause) => currentChannel.i0.error(cause),
                            (value) => currentChannel.i0.done(value),
                          );
                        }
                        case State.ChannelStateTag.Emit: {
                          return currentChannel.i0.emit(inputExecutor.getEmit()).flatMap(() => drainer);
                        }
                        case State.ChannelStateTag.Effect: {
                          return state.effect.matchCauseIO(
                            (cause) => currentChannel.i0.error(cause),
                            () => drainer,
                          );
                        }
                        case State.ChannelStateTag.Read: {
                          return readUpstream(
                            state,
                            () => drainer,
                            (cause: Cause<any>) => currentChannel.i0.error(cause),
                          );
                        }
                      }
                    }),
                  );
                  result = new State.Effect(
                    drainer.fork.flatMap((fiber) =>
                      IO.succeed(() => {
                        this.addFinalizer((exit) =>
                          fiber.interrupt.zipRight(
                            IO.defer(() => {
                              const effect = this.restorePipe(exit, inputExecutor);
                              if (effect !== null) {
                                return effect;
                              } else {
                                return IO.unit;
                              }
                            }),
                          ),
                        );
                      }),
                    ),
                  );
                }
                break;
              }
              case ChannelTag.PipeTo: {
                const previousInput = this.input;
                const leftExec      = new ChannelExecutor(currentChannel.i0, this.providedEnv, (_) =>
                  this.executeCloseLastSubstream(_),
                );
                leftExec.input = previousInput;
                this.input     = leftExec;
                this.addFinalizer((exit) => {
                  const effect = this.restorePipe(exit, previousInput);
                  if (effect !== null) {
                    return effect;
                  } else {
                    return IO.unit;
                  }
                });
                this.currentChannel = currentChannel.i1();
                break;
              }
              case ChannelTag.Read: {
                const read = currentChannel;
                if (this.input !== null) {
                  const continueAsReader = (exit: Exit<unknown, unknown>) => {
                    try {
                      this.currentChannel = exit.match(read.i1.i1, read.i1.i0);
                    } catch (e) {
                      this.currentChannel = Channel.failCauseNow(Cause.halt(e));
                    }
                  };
                  result = new State.Read(
                    this.input,
                    identity,
                    (out) => {
                      try {
                        this.currentChannel = read.i0(out);
                      } catch (e) {
                        continueAsReader(Exit.halt(e));
                      }
                      return null;
                    },
                    (exit) => {
                      continueAsReader(exit);
                      return null;
                    },
                  );
                } else {
                  this.currentChannel = read.i1.i0(undefined);
                }
                break;
              }
              case ChannelTag.Done: {
                result = this.doneSucceed(currentChannel.i0());
                break;
              }
              case ChannelTag.Halt: {
                result = this.doneHalt(currentChannel.i0());
                break;
              }
              case ChannelTag.FromIO: {
                const pio = this.provide(currentChannel.i0);
                result    = new State.Effect(
                  pio.matchCauseIO(
                    (cause) => {
                      const state = this.doneHalt(cause);
                      if (state !== null && state._tag === State.ChannelStateTag.Effect) {
                        return state.effect;
                      } else {
                        return IO.unit;
                      }
                    },
                    (z) => {
                      const state = this.doneSucceed(z);
                      if (state !== null && state._tag === State.ChannelStateTag.Effect) {
                        return state.effect;
                      } else {
                        return IO.unit;
                      }
                    },
                  ),
                );
                break;
              }
              case ChannelTag.Defer: {
                this.currentChannel = currentChannel.i0();
                break;
              }
              case ChannelTag.Emit: {
                this.emitted        = currentChannel.i0();
                this.currentChannel = Channel.unit;
                result              = State._Emit;
                break;
              }
              case ChannelTag.Ensuring: {
                this.runEnsuring(currentChannel);
                break;
              }
              case ChannelTag.ConcatAll: {
                const innerExecuteLastClose = (f: URIO<Env, any>) => {
                  const outerClose        = this.closeLastSubstream;
                  this.closeLastSubstream = null;
                  return outerClose === null
                    ? this.executeCloseLastSubstream(f)
                    : this.executeCloseLastSubstream(
                        outerClose.matchCauseIO(
                          (cause) => {
                            this.closeLastSubstream = combineFinalizers(
                              this.closeLastSubstream,
                              IO.failCauseNow(cause),
                            );
                            return f;
                          },
                          () => f,
                        ),
                      );
                };
                const exec             = new ChannelExecutor(() => currentChannel.i4, this.providedEnv, innerExecuteLastClose);
                exec.input             = this.input;
                this.activeSubexecutor = new PullFromUpstream(
                  exec,
                  currentChannel.i5,
                  NO_DONE,
                  Queue.empty(),
                  currentChannel.i0,
                  currentChannel.i1,
                  currentChannel.i2,
                  currentChannel.i3,
                );
                this.closeLastSubstream = null;
                this.currentChannel     = null;
                break;
              }
              case ChannelTag.Fold: {
                this.doneStack      = this.doneStack.prepend(currentChannel.i1);
                this.currentChannel = currentChannel.i0;
                break;
              }
              case ChannelTag.BracketOut: {
                result = this.runBracketOut(currentChannel);
                break;
              }
              case ChannelTag.Provide: {
                const previousEnv   = this.providedEnv;
                this.providedEnv    = currentChannel.i0;
                this.currentChannel = currentChannel.i1;
                this.addFinalizer(() =>
                  IO.succeed(() => {
                    this.providedEnv = previousEnv;
                  }),
                );
                break;
              }
            }
          } catch (e) {
            this.currentChannel = Channel.failCauseNow(Cause.halt(e));
          }
        }
      }
    }
    return result as ChannelState<Env, OutErr>;
  }

  private restorePipe(exit: Exit<unknown, unknown>, prev: ErasedExecutor<Env> | null): IO<Env, never, unknown> | null {
    const currInput = this.input;
    this.input      = prev;
    return currInput !== null ? currInput.close(exit) : IO.unit;
  }

  private popAllFinalizers(exit: Exit<unknown, unknown>): URIO<Env, any> | null {
    /**
     * @@ tailRec
     */
    const unwind = (acc: List<Finalizer>): List<Finalizer> => {
      if (this.doneStack.isEmpty()) {
        return acc.reverse;
      } else {
        const head     = this.doneStack.unsafeHead;
        this.doneStack = this.doneStack.unsafeTail;
        concreteContinuation(head);
        if (head._tag === ChannelTag.ContinuationK) {
          return unwind(acc);
        } else {
          return unwind(acc.prepend(head.i0));
        }
      }
    };
    const finalizers = unwind(List.empty());
    if (finalizers.isEmpty()) {
      return null;
    }
    const effect = this.runFinalizers(finalizers, exit);
    this.storeInProgressFinalizer(effect);
    return effect;
  }

  private popNextFinalizers(): List<ContinuationFinalizer> {
    const builder = new ListBuffer<ContinuationFinalizer>();
    while (!this.doneStack.isEmpty()) {
      const head = this.doneStack.unsafeHead;
      concreteContinuation(head);
      if (head._tag === ChannelTag.ContinuationK) {
        break;
      } else {
        builder.append(head);
        this.doneStack = this.doneStack.unsafeTail;
      }
    }
    return builder.toList;
  }

  private storeInProgressFinalizer(finalizer: URIO<Env, unknown> | null): void {
    this.inProgressFinalizer = finalizer;
  }

  private clearInProgressFinalizer(): void {
    this.inProgressFinalizer = null;
  }

  close(exit: Exit<unknown, unknown>): IO<Env, never, unknown> | null {
    const closeLast         = this.closeLastSubstream;
    this.closeLastSubstream = null;

    const runInProgressFinalizers =
      this.inProgressFinalizer !== null
        ? this.inProgressFinalizer.ensuring(IO.succeed(this.clearInProgressFinalizer()))
        : null;

    const closeSubexecutors: URIO<Env, unknown> | null =
      this.activeSubexecutor === null ? null : this.activeSubexecutor.close(exit);

    let closeSelf: URIO<Env, unknown> | null = null;
    const selfFinalizers                     = this.popAllFinalizers(exit);
    if (selfFinalizers !== null) {
      closeSelf = selfFinalizers.ensuring(IO.succeed(this.clearInProgressFinalizer()));
    }

    const combined = combineFinalizers(
      combineFinalizers(closeLast, closeSubexecutors),
      combineFinalizers(runInProgressFinalizers, closeSelf),
    );
    return combined === null ? null : combined.uninterruptible;
  }

  private processCancellation(): ChannelState<Env, unknown> {
    this.currentChannel = null;
    this.done           = this.cancelled;
    this.cancelled      = null;
    return State._Done;
  }

  private finishSubexecutorWithCloseEffect(
    subexecDone: Exit<unknown, unknown>,
    ...closeFns: ReadonlyArray<(exit: Exit<unknown, unknown>) => URIO<Env, unknown> | null>
  ): ChannelState<Env, unknown> | null {
    this.addFinalizer(() =>
      IO.foreach(
        closeFns,
        (closeFn) =>
          IO.succeed(closeFn(subexecDone)).flatMap((closeEffect) => (closeEffect !== null ? closeEffect : IO.unit))
            .result,
      )
        .map((results) => Exit.collectAll(results).getOrElse(Exit.unit as Exit<never, unknown>))
        .flatMap(IO.fromExitNow),
    );
    const state = subexecDone.match(
      (e) => this.doneHalt(e),
      (a) => this.doneSucceed(a),
    );
    this.activeSubexecutor = null;
    return state;
  }

  private runFinalizers(
    finalizers: List<(e: Exit<unknown, unknown>) => URIO<Env, unknown>>,
    exit: Exit<unknown, unknown>,
  ): URIO<Env, unknown> {
    if (finalizers.isEmpty()) {
      return IO.unit;
    }
    return IO.foreach(finalizers, (cont) => IO.defer(() => cont(exit)).result)
      .map((results) => Exit.collectAll(results).getOrElse(Exit.unit as Exit<never, unknown>))
      .flatMap(IO.fromExitNow);
  }

  private runSubexecutor(): ChannelState<Env, unknown> | null {
    switch (this.activeSubexecutor!._tag) {
      case SubexecutorStackTag.PullFromUpstream: {
        return this.pullFromUpstream(this.activeSubexecutor as PullFromUpstream<Env>);
      }
      case SubexecutorStackTag.DrainChildExecutors: {
        return this.drainChildExecutors(this.activeSubexecutor as DrainChildExecutors<Env>);
      }
      case SubexecutorStackTag.PullFromChild: {
        return this.pullFromChild(
          (this.activeSubexecutor as PullFromChild<Env>).childExecutor,
          (this.activeSubexecutor as PullFromChild<Env>).parentSubexecutor,
          (this.activeSubexecutor as PullFromChild<Env>).onEmit,
          this.activeSubexecutor as PullFromChild<Env>,
        );
      }
      case SubexecutorStackTag.Emit: {
        this.emitted           = (this.activeSubexecutor as Emit<Env>).value;
        this.activeSubexecutor = (this.activeSubexecutor as Emit<Env>).next;
        return State._Emit;
      }
    }
  }

  private replaceSubexecutor(nextSubExec: Subexecutor<Env>): void {
    this.currentChannel    = null;
    this.activeSubexecutor = nextSubExec;
  }

  private applyUpstreamPullStrategy(
    upstreamFinished: boolean,
    queue: Queue<PullFromChild<Env> | null>,
    strategy: UpstreamPullStrategy<any>,
  ): readonly [Maybe<any>, Queue<PullFromChild<Env> | null>] {
    switch (strategy._tag) {
      case "PullAfterNext": {
        return [
          strategy.emitSeparator,
          !upstreamFinished || queue.some((_) => _ !== null) ? queue.prepend(null) : queue,
        ];
      }
      case "PullAfterAllEnqueued": {
        return [
          strategy.emitSeparator,
          !upstreamFinished || queue.some((_) => _ !== null) ? queue.enqueue(null) : queue,
        ];
      }
    }
  }

  private pullFromUpstream(subexec: PullFromUpstream<Env>): ChannelState<Env, any> | null {
    return subexec.activeChildExecutors.dequeue.match(
      () => this.performPullFromUpstream(subexec),
      ([activeChild, rest]) => {
        if (activeChild === null) {
          return this.performPullFromUpstream(
            new PullFromUpstream(
              subexec.upstreamExecutor,
              subexec.createChild,
              subexec.lastDone,
              rest,
              subexec.combineChildResults,
              subexec.combineWithChildResult,
              subexec.onPull,
              subexec.onEmit,
            ),
          );
        } else {
          this.replaceSubexecutor(
            new PullFromChild(
              activeChild.childExecutor,
              new PullFromUpstream(
                subexec.upstreamExecutor,
                subexec.createChild,
                subexec.lastDone,
                rest,
                subexec.combineChildResults,
                subexec.combineWithChildResult,
                subexec.onPull,
                subexec.onEmit,
              ),
              activeChild.onEmit,
            ),
          );
          return null;
        }
      },
    );
  }

  private performPullFromUpstream(subexec: PullFromUpstream<Env>): ChannelState<Env, any> {
    return new State.Read(
      subexec.upstreamExecutor,
      (effect) => {
        const closeLast         = this.closeLastSubstream === null ? IO.unit : this.closeLastSubstream;
        this.closeLastSubstream = null;
        return this.executeCloseLastSubstream(closeLast).zipRight(effect);
      },
      (emitted) => {
        const setupChild = () => {
          const childExecutor = new ChannelExecutor(
            () => subexec.createChild(emitted),
            this.providedEnv,
            (_) => this.executeCloseLastSubstream(_),
          );
          childExecutor.input = this.input;
          const [emitSeparator, updatedChildExecutors] = this.applyUpstreamPullStrategy(
            false,
            subexec.activeChildExecutors,
            subexec.onPull(UpstreamPullRequest.Pulled(emitted)),
          );
          this.activeSubexecutor = new PullFromChild(
            childExecutor,
            new PullFromUpstream(
              subexec.upstreamExecutor,
              subexec.createChild,
              subexec.lastDone,
              updatedChildExecutors,
              subexec.combineChildResults,
              subexec.combineWithChildResult,
              subexec.onPull,
              subexec.onEmit,
            ),
            subexec.onEmit,
          );
          if (emitSeparator.isJust()) {
            this.activeSubexecutor = new Emit(emitSeparator.value, this.activeSubexecutor);
          }
        };
        if (this.closeLastSubstream !== null) {
          const closeLast         = this.closeLastSubstream;
          this.closeLastSubstream = null;
          return this.executeCloseLastSubstream(closeLast).map(setupChild);
        } else {
          setupChild();
          return null;
        }
      },
      (exit) => {
        if (subexec.activeChildExecutors.some((_) => _ !== null)) {
          const drain = new DrainChildExecutors(
            subexec.upstreamExecutor,
            subexec.lastDone,
            subexec.activeChildExecutors.enqueue(null),
            exit,
            subexec.combineChildResults,
            subexec.combineWithChildResult,
            subexec.onPull,
          );

          if (this.closeLastSubstream !== null) {
            const closeLast         = this.closeLastSubstream;
            this.closeLastSubstream = null;
            return this.executeCloseLastSubstream(closeLast).map(() => {
              this.replaceSubexecutor(drain);
            });
          } else {
            this.replaceSubexecutor(drain);
            return null;
          }
        } else {
          const lastClose         = this.closeLastSubstream;
          this.closeLastSubstream = null;
          return State.effectOrNullIgnored(
            this.finishSubexecutorWithCloseEffect(
              exit.map((_) =>
                subexec.combineWithChildResult(subexec.lastDone === NO_DONE ? null : subexec.lastDone, _),
              ),
              () => lastClose,
              (exit) => subexec.upstreamExecutor.close(exit),
            ),
          );
        }
      },
    );
  }

  private drainChildExecutors(subexec: DrainChildExecutors<Env>): ChannelState<Env, any> | null {
    return subexec.activeChildExecutors.dequeue.match(
      () => {
        const lastClose         = this.closeLastSubstream;
        this.closeLastSubstream = null;
        return this.finishSubexecutorWithCloseEffect(
          subexec.upstreamDone.map((_) =>
            subexec.combineWithChildResult(subexec.lastDone === NO_DONE ? null : subexec.lastDone, _),
          ),
          () => lastClose,
          (_) => subexec.upstreamExecutor.close(_),
        );
      },
      ([activeChild, rest]) => {
        if (activeChild === null) {
          const [emitSeparator, remainingExecutors] = this.applyUpstreamPullStrategy(
            true,
            rest,
            subexec.onPull(UpstreamPullRequest.NoUpstream(rest.count((_) => _ !== null))),
          );
          this.replaceSubexecutor(
            new DrainChildExecutors(
              subexec.upstreamExecutor,
              subexec.lastDone,
              remainingExecutors,
              subexec.upstreamDone,
              subexec.combineChildResults,
              subexec.combineWithChildResult,
              subexec.onPull,
            ),
          );
          return emitSeparator.match(
            () => null,
            (value) => {
              this.emitted = value;
              return State._Emit;
            },
          );
        } else {
          this.replaceSubexecutor(
            new PullFromChild(
              activeChild.childExecutor,
              new DrainChildExecutors(
                subexec.upstreamExecutor,
                subexec.lastDone,
                rest,
                subexec.upstreamDone,
                subexec.combineChildResults,
                subexec.combineWithChildResult,
                subexec.onPull,
              ),
              activeChild.onEmit,
            ),
          );
          return null;
        }
      },
    );
  }

  private pullFromChild(
    childExecutor: ErasedExecutor<Env>,
    parentSubexecutor: Subexecutor<Env>,
    onEmitted: (_: any) => ChildExecutorDecision,
    subexec: PullFromChild<Env>,
  ): ChannelState<Env, any> | null {
    const handleSubexecFailure = (cause: Cause<any>): ChannelState<Env, any> | null => {
      const lastClose         = this.closeLastSubstream;
      this.closeLastSubstream = null;
      return this.finishSubexecutorWithCloseEffect(
        Exit.failCause(cause),
        () => lastClose,
        (_) => parentSubexecutor.close(_),
        (_) => childExecutor.close(_),
      );
    };

    const finishWithDoneValue = (doneValue: any): void => {
      switch (parentSubexecutor._tag) {
        case SubexecutorStackTag.PullFromUpstream: {
          const modifiedParent = new PullFromUpstream(
            parentSubexecutor.upstreamExecutor,
            parentSubexecutor.createChild,
            parentSubexecutor.lastDone !== NO_DONE
              ? parentSubexecutor.combineChildResults(parentSubexecutor.lastDone, doneValue)
              : doneValue,
            parentSubexecutor.activeChildExecutors,
            parentSubexecutor.combineChildResults,
            parentSubexecutor.combineWithChildResult,
            parentSubexecutor.onPull,
            parentSubexecutor.onEmit,
          );
          this.closeLastSubstream = combineFinalizers(
            this.closeLastSubstream,
            childExecutor.close(Exit.succeed(doneValue)),
          );
          this.replaceSubexecutor(modifiedParent);
          break;
        }
        case SubexecutorStackTag.DrainChildExecutors: {
          const modifiedParent = new DrainChildExecutors(
            parentSubexecutor.upstreamExecutor,
            parentSubexecutor.lastDone !== NO_DONE
              ? parentSubexecutor.combineChildResults(parentSubexecutor.lastDone, doneValue)
              : doneValue,
            parentSubexecutor.activeChildExecutors,
            parentSubexecutor.upstreamDone,
            parentSubexecutor.combineChildResults,
            parentSubexecutor.combineWithChildResult,
            parentSubexecutor.onPull,
          );
          this.closeLastSubstream = combineFinalizers(
            this.closeLastSubstream,
            childExecutor.close(Exit.succeed(doneValue)),
          );
          this.replaceSubexecutor(modifiedParent);
          break;
        }
        default: {
          throw new Error("Bug: this should not get here");
        }
      }
    };

    return new State.Read(
      childExecutor,
      (effect) => {
        const closeLast         = this.closeLastSubstream === null ? IO.unit : this.closeLastSubstream;
        this.closeLastSubstream = null;
        return this.executeCloseLastSubstream(closeLast).zipRight(effect);
      },
      (emitted) => {
        onEmitted(emitted).match(
          () => void 0,
          (doneValue) => finishWithDoneValue(doneValue),
          () => {
            const modifiedParent = parentSubexecutor.enqueuePullFromChild(subexec);
            this.replaceSubexecutor(modifiedParent);
          },
        );
        this.activeSubexecutor = new Emit(emitted, this.activeSubexecutor);
        return null;
      },
      (exit) =>
        exit.match(
          (cause) => State.effectOrNullIgnored(handleSubexecFailure(cause)),
          (doneValue) => {
            finishWithDoneValue(doneValue);
            return null;
          },
        ),
    );
  }

  private doneSucceed(z: unknown): ChannelState<Env, unknown> | null {
    if (this.doneStack.isEmpty()) {
      this.done           = Exit.succeed(z);
      this.currentChannel = null;
      return State._Done;
    }
    const head = this.doneStack.unsafeHead;
    concreteContinuation(head);

    if (head._tag === ChannelTag.ContinuationK) {
      this.doneStack = this.doneStack.unsafeTail;
      try {
        this.currentChannel = head.i0(z);
      } catch (e) {
        return this.doneHalt(Cause.halt(e));
      }
      return null;
    } else {
      const finalizers = this.popNextFinalizers();

      if (this.doneStack.isEmpty()) {
        this.doneStack      = finalizers;
        this.done           = Exit.succeed(z);
        this.currentChannel = null;
        return State._Done;
      } else {
        const finalizerEffect = this.runFinalizers(
          finalizers.map((_) => _.i0),
          Exit.succeed(z),
        );
        this.storeInProgressFinalizer(finalizerEffect);
        return new State.Effect(
          finalizerEffect
            .ensuring(
              IO.succeed(() => {
                this.clearInProgressFinalizer();
              }),
            )
            .uninterruptible.matchCauseIO(
              (cause) => IO.succeed(() => this.doneHalt(cause)),
              () => IO.succeed(() => this.doneSucceed(z)),
            ),
        );
      }
    }
  }

  private doneHalt(cause: Cause<unknown>): ChannelState<Env, unknown> | null {
    if (this.doneStack.isEmpty()) {
      this.done           = Exit.failCause(cause);
      this.currentChannel = null;
      return State._Done;
    }
    const head = this.doneStack.unsafeHead!;
    concreteContinuation(head);

    if (head._tag === ChannelTag.ContinuationK) {
      this.doneStack = this.doneStack.unsafeTail;
      try {
        this.currentChannel = head.i1(cause);
      } catch (e) {
        return this.doneHalt(Cause.halt(e));
      }
      return null;
    } else {
      const finalizers = this.popNextFinalizers();

      if (this.doneStack.isEmpty()) {
        this.doneStack      = finalizers;
        this.done           = Exit.failCause(cause);
        this.currentChannel = null;
        return State._Done;
      } else {
        const finalizerEffect = this.runFinalizers(
          finalizers.map((_) => _.i0),
          Exit.failCause(cause),
        );
        this.storeInProgressFinalizer(finalizerEffect);
        return new State.Effect(
          finalizerEffect
            .ensuring(
              IO.succeed(() => {
                this.clearInProgressFinalizer();
              }),
            )
            .uninterruptible.matchCauseIO(
              (finalizerCause) => IO.succeed(() => this.doneHalt(Cause.sequential(cause, finalizerCause))),
              () => IO.succeed(() => this.doneHalt(cause)),
            ),
        );
      }
    }
  }

  private addFinalizer(f: Finalizer) {
    const op       = new ChannelPrimitive(ChannelTag.ContinuationFinalizer);
    op.i0          = f;
    this.doneStack = this.doneStack.prepend(op as any);
  }

  private provide<Env, OutErr, OutDone>(
    io: IO<Env, OutErr, OutDone>,
    __tsplusTrace?: string,
  ): IO<Env, OutErr, OutDone> {
    if (this.providedEnv === null) {
      return io;
    } else {
      return io.provideEnvironment(this.providedEnv);
    }
  }

  private runBracketOut(bracketOut: BracketOut): ChannelState<Env, unknown> | null {
    return new State.Effect(
      IO.uninterruptible(
        this.provide(bracketOut.i0).matchCauseIO(
          (cause) =>
            IO.succeed(() => {
              this.currentChannel = Channel.failCause(cause);
            }),
          (out) =>
            IO.succeed(() => {
              this.addFinalizer((e) => this.provide(bracketOut.i1(out, e)));
              this.currentChannel = Channel.write(() => out);
            }),
        ),
      ),
    );
  }

  private runEnsuring(ensuring: Ensuring) {
    const env = this.providedEnv;
    this.addFinalizer((exit) => (env === null ? ensuring.i1(exit) : ensuring.i1(exit).provideEnvironment(env)));
    this.currentChannel = ensuring.i0;
  }
}
