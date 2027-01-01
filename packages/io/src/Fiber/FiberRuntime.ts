/* eslint perfectionist/sort-classes: "error" */

import type { Running } from "../FiberStatus.js";
import type { Scheduler } from "../internal/Scheduler.js";
import type { OnSuccess, OnSuccessAndFailure, UIO, UpdateRuntimeFlags, WhileLoop } from "../IO/definition.js";
import type { RuntimeFlags } from "../RuntimeFlags.js";

import { IterableWeakSet } from "@fncts/base/collection/weak/IterableWeakSet";
import { EitherTag } from "@fncts/base/data/Either";
import { isIOError } from "@fncts/base/data/exceptions";
import { ExitTag } from "@fncts/base/data/Exit";
import { MaybeTag } from "@fncts/base/data/Maybe";
import { Trace } from "@fncts/base/data/Trace";
import { assert } from "@fncts/base/util/assert";
import { FiberTypeId, FiberVariance } from "@fncts/io/Fiber/definition";
import { StackTraceBuilder } from "@fncts/io/internal/StackTraceBuilder";

import { FiberStatus } from "../FiberStatus.js";
import { IOPrimitive, IOTag } from "../IO/definition.js";
import { RuntimeFlag } from "../RuntimeFlag.js";
import { disableInterruption, enableInterruption } from "../RuntimeFlags/Patch.js";

const MAX_FORKS_BEFORE_YIELD = 128;
const INITIAL_STACK_SIZE     = 16;
const STACK_IDX_GC_THRESHOLD = 128;

export type Continuation = OnSuccess | OnSuccessAndFailure | WhileLoop | UpdateRuntimeFlags;

/**
 * @@ type fncts.io.Fiber
 */
export class FiberRuntime<E, A> implements Fiber.Runtime<E, A> {
  readonly _tag = "RuntimeFiber";

  declare [FiberVariance]: {
    readonly _E: (_: never) => E;
    readonly _A: (_: never) => A;
  };

  get await(): UIO<Exit<E, A>> {
    return IO.defer(this.awaitUnsafe());
  }

  get children(): UIO<Conc<FiberRuntime<any, any>>> {
    return IO(this.childrenChunk(this._children));
  }

  get fiberRefs(): UIO<FiberRefs> {
    return IO(this._fiberRefs);
  }

  get [FiberTypeId](): FiberTypeId {
    return FiberTypeId;
  }

  get id(): FiberId.Runtime {
    return this.fiberId;
  }

  get inheritAll(): UIO<void> {
    return IO.withFiberRuntime((parentFiber, parentStatus) => {
      const parentFiberId      = parentFiber.id;
      const parentFiberRefs    = parentFiber.getFiberRefs();
      const parentRuntimeFlags = parentStatus.runtimeFlags;

      const childFiberRefs   = this.getFiberRefs();
      const updatedFiberRefs = parentFiberRefs.join(parentFiberId, childFiberRefs);

      parentFiber.setFiberRefs(updatedFiberRefs);

      return this.runtimeFlags.flatMap((childRuntimeFlags) => {
        const patch = parentRuntimeFlags
          .diff(childRuntimeFlags)
          .exclude(RuntimeFlag.WindDown)
          .exclude(RuntimeFlag.Interruption);

        return IO.updateRuntimeFlags(patch);
      });
    });
  }

  get location(): string | undefined {
    return this.fiberId.location;
  }

  get poll(): UIO<Maybe<Exit<E, A>>> {
    return IO.succeed(Maybe.fromNullable(this.exitValue()));
  }

  get runtimeFlags(): UIO<RuntimeFlags> {
    return IO(this._runtimeFlags);
  }

  get scope() {
    return FiberScope.unsafeMake(this);
  }

  get status(): UIO<FiberStatus> {
    return IO(this.getStatus());
  }

  get trace(): UIO<Trace> {
    return IO(this.generateStackTrace());
  }

  private _asyncContWith: ((_: IO<any, any, any>) => any) | null = null;
  private _blockingOn: FiberId | null = null;
  private _children: IterableWeakSet<FiberRuntime<any, any>> | null = null;
  private _currentScheduler: Scheduler        = FiberRef.currentScheduler.initial;
  private _currentSupervisor: Supervisor<any> = Supervisor.none;
  private _exitValue: Exit<E, A> | null       = null;
  private _fiberRefs: FiberRefs;
  private _forksSinceYield = 0;
  private _isInterrupted   = false;
  private _lastTrace: string | undefined;
  private readonly _lifecycleSupervisor: Supervisor<any>;
  private _maxFiberOps                                    = FiberRef.currentMaxFiberOps.initial;
  private _nextEffect: IO.Concrete | null                 = null;
  private _observers: Set<(_: Exit<E, A>) => void> | null = null;
  private _pendingInterrupt = false;
  private _runtimeFlags: RuntimeFlags;
  private _scheduled = false;
  private _stack: Array<Continuation> | null = null;
  private _stackSize = 0;
  private _unwound   = false;
  private running    = false;

  constructor(
    readonly fiberId: FiberId.Runtime,
    fiberRefs0: FiberRefs,
    readonly runtimeFlags0: RuntimeFlags,
  ) {
    this._fiberRefs    = fiberRefs0;
    this._runtimeFlags = runtimeFlags0;
    this._lastTrace    = fiberId.location;
    if (!fiberRefs0.unFiberRefs.isEmpty) {
      this.syncAllCachedFiberRefs();
    }
    this._lifecycleSupervisor = this._currentSupervisor;
  }

  addChild(child: FiberRuntime<any, any>): void {
    if (!child.isAlive()) {
      return;
    }
    if (this.isAlive()) {
      this.getChildren().add(child);
      if (this.shouldInterrupt()) {
        child.tellInterrupt(this.getInterruptedCause());
      }
    } else {
      child.tellInterrupt(this.getParentInterruptCause());
    }
  }

  addChildren(children: Iterable<FiberRuntime<any, any>>): void {
    for (const child of children) {
      this.addChild(child);
    }
  }

  addObserver(observer: (exit: Exit<E, A>) => void): void {
    if (this._exitValue !== null) {
      observer(this._exitValue);
    } else {
      if (this._observers === null) {
        this._observers = new Set();
      }
      this._observers.add(observer);
    }
  }

  deleteFiberRef(ref: FiberRef<any>): void {
    this._fiberRefs = this._fiberRefs.delete(ref);
    this.syncCachedFiberRef(ref, ref.initial);
  }

  exitValue(): Exit<E, A> | null {
    return this._exitValue;
  }

  generateStackTrace() {
    const builder = new StackTraceBuilder();

    const stack = this._stack;
    const size  = this._stackSize;

    if (stack !== null) {
      for (let i = Math.min(stack.length, size) - 1; i >= 0; i--) {
        const k = stack[i];
        if (k != null) {
          builder.append(TraceElement.parse(k.trace));
        }
      }

      builder.append(TraceElement.parse(this.id.location));
    }
    return new Trace(this.fiberId, builder.result());
  }

  getChildren(): Set<FiberRuntime<any, any>> {
    let children = this._children;
    if (children === null) {
      children       = new IterableWeakSet();
      this._children = children;
    }
    return children;
  }

  getFiberRef<A>(fiberRef: FiberRef<A>): A {
    const stack = this._fiberRefs.unFiberRefs.unsafeGet(fiberRef);
    return stack !== undefined ? (stack.head[1] as A) : fiberRef.initial;
  }

  getFiberRefs(): FiberRefs {
    return this._fiberRefs;
  }

  getInterruptedCause(): Cause<never> {
    return this.getFiberRef(FiberRef.interruptedCause);
  }

  getSupervisor(): Supervisor<any> {
    return this._currentSupervisor;
  }

  interruptAs(fiberId: FiberId, __tsplusTrace?: string): UIO<Exit<E, A>> {
    return IO.defer(() => {
      const exit = this._exitValue;
      if (exit !== null) {
        return Exit.succeed(exit);
      } else {
        const cause = Cause.interrupt(fiberId, Trace(this.fiberId, Conc.single(TraceElement.parse(__tsplusTrace))));
        this.tellInterrupt(cause);
        return this.awaitUnsafe(__tsplusTrace);
      }
    });
  }

  interruptAsFork(fiberId: FiberId, __tsplusTrace?: string): UIO<void> {
    return IO.succeed(() => {
      const cause = Cause.interrupt(fiberId);
      this.tellInterrupt(cause);
    });
  }

  isAlive(): boolean {
    return this._exitValue === null;
  }

  isDone(): boolean {
    return this._exitValue !== null;
  }

  isFatal(t: unknown): boolean {
    return this.getFiberRef(FiberRef.currentIsFatal).apply(t);
  }

  isInterrupted(): boolean {
    return this._isInterrupted;
  }

  log(message: () => string, cause: Cause<any>, overrideLogLevel: Maybe<LogLevel>, trace?: string): void {
    const logLevel    = overrideLogLevel.getOrElse(this.getFiberRef(FiberRef.currentLogLevel));
    const spans       = this.getFiberRef(FiberRef.currentLogSpan);
    const annotations = this.getFiberRef(FiberRef.currentLogAnnotations);
    const contextMap  = this.getFiberRefs();
    Logger.defaultString
      .map((s) => console.log(s))
      .filterLogLevel((level) => level >= LogLevel.Info)
      .log(
        TraceElement.parse(trace),
        this.fiberId,
        logLevel,
        message,
        cause,
        contextMap.unFiberRefs,
        spans,
        annotations,
      );
  }

  removeChild(child: FiberRuntime<any, any>) {
    if (this._children !== null) {
      this._children.delete(child);
    }
  }

  removeObserver(observer: (exit: Exit<E, A>) => void): void {
    if (this._observers !== null) {
      this._observers.delete(observer);
    }
  }

  resume<R>(effect: IO<R, E, A>) {
    this.scheduleResume(IO.concrete(effect));
  }

  runLoop(effect: IO.Concrete): Exit<any, any> | null {
    assert(this.running, "Invalid state in FiberRuntime: Fiber is not running");

    let op: IO.Concrete = effect;
    let ops             = 0;
    let stackIndex      = this._stackSize;

    while (true) {
      if ((this._runtimeFlags & RuntimeFlag.OpSupervision) !== 0) {
        this._currentSupervisor.unsafeOnEffect(this, op);
      }

      if (this._pendingInterrupt) {
        this._pendingInterrupt = false;
        if (this.isInterruptible()) {
          this.updateLastTrace(op.trace);
          op = IO.concrete(IO.failCauseNow(this.getInterruptedCause()));
        }
      }

      ops += 1;

      if (ops > this._maxFiberOps && this._runtimeFlags.cooperativeYielding) {
        this.updateLastTrace(op.trace);
        this._nextEffect = op;
        return null;
      }

      switch (op._ioOpCode) {
        case IOTag.SucceedNow:
        case IOTag.Sync: {
          let value: any;
          if (op._ioOpCode === IOTag.SucceedNow) {
            value = op.i0;
          } else {
            this.updateLastTrace(op.trace);
            value = op.i0();
            if (this._pendingInterrupt && this.isInterruptible()) {
              this._pendingInterrupt = false;
              op                     = IO.concrete(IO.failCauseNow(this.getInterruptedCause()));
              break;
            }
          }

          let nextOp: IO.Concrete | null = null;

          while (nextOp === null && stackIndex > 0) {
            const continuation = this._stack![stackIndex - 1]!;
            if (continuation._ioOpCode === IOTag.WhileLoop) {
              continuation.i2(value);
              if (continuation.i0()) {
                nextOp = IO.concrete(continuation.i1());
              } else {
                stackIndex -= 1;
                this.popStackFrame(stackIndex);
                nextOp = IO.concrete(IO.unit);
              }
            } else {
              stackIndex -= 1;
              this.popStackFrame(stackIndex);
              switch (continuation._ioOpCode) {
                case IOTag.OnSuccess:
                  nextOp = IO.concrete(continuation.i1(value));
                  break;
                case IOTag.OnSuccessAndFailure:
                  nextOp = IO.concrete(continuation.i2(value));
                  break;
                case IOTag.UpdateRuntimeFlags:
                  if (!this.ignoreFlagsUpdate(continuation.i0, stackIndex)) {
                    nextOp = this.patchRuntimeFlags(continuation.i0, null, null);
                  }
                  break;
              }
            }
          }

          if (nextOp === null) {
            return Exit.succeed(value);
          }

          op = nextOp;
          break;
        }
        case IOTag.OnSuccess: {
          this.updateLastTrace(op.trace);

          const first = op.i0;

          if (first === IO.unit) {
            op = IO.concrete(op.i1(undefined));
          } else if (first._ioOpCode === IOTag.Sync) {
            this.updateLastTrace(first.trace);
            const value = first.i0();
            if (this._pendingInterrupt && this.isInterruptible()) {
              this._pendingInterrupt = false;
              op                     = IO.concrete(IO.failCauseNow(this.getInterruptedCause()));
              break;
            }
            op = IO.concrete(op.i1(value));
          } else {
            stackIndex = this.pushStackFrame(op, stackIndex);
            op         = IO.concrete(first);
          }
          break;
        }
        case IOTag.OnSuccessAndFailure: {
          this.updateLastTrace(op.trace);

          stackIndex = this.pushStackFrame(op, stackIndex);
          op         = IO.concrete(op.i0);
          break;
        }
        case IOTag.Async: {
          this.updateLastTrace(op.trace);
          const blockingOn = op.i1;

          let nextOp = this.initiateAsync(op.i0);

          if (nextOp === null) {
            nextOp           = this._nextEffect;
            this._nextEffect = null;
          }

          if (nextOp === null) {
            this._blockingOn = blockingOn();
            return null;
          }

          this._asyncContWith = null;
          this._blockingOn    = null;

          if (this.shouldInterrupt()) {
            op = IO.concrete(IO.failCauseNow(this.getInterruptedCause()));
          } else {
            op = nextOp;
          }

          break;
        }
        case IOTag.UpdateRuntimeFlagsWithin: {
          const trace = op.trace;
          this.updateLastTrace(trace);
          const updateFlags     = op.i0;
          const oldRuntimeFlags = this._runtimeFlags;
          const newRuntimeFlags = updateFlags.patch(oldRuntimeFlags);

          if (newRuntimeFlags === oldRuntimeFlags) {
            op = IO.concrete(op.i1(oldRuntimeFlags));
          } else if (newRuntimeFlags.interruptible && this._isInterrupted) {
            op = IO.concrete(IO.failCauseNow(this.getInterruptedCause()));
          } else {
            this.patchRuntimeFlagsOnly(updateFlags);

            const revertFlags = newRuntimeFlags.diff(oldRuntimeFlags);
            const k           = IO.updateRuntimeFlags(revertFlags, trace) as UpdateRuntimeFlags;

            stackIndex = this.pushStackFrame(k, stackIndex);
            op         = IO.concrete(op.i1(oldRuntimeFlags));
          }
          break;
        }
        case IOTag.Stateful: {
          const trace = op.trace;
          this.updateLastTrace(trace);
          op = IO.concrete(op.i0(this, FiberStatus.running(this._runtimeFlags, trace) as Running));
          break;
        }
        case IOTag.Fail: {
          let cause = op.i0();

          let nextOp: IO.Concrete | null = null;

          if (stackIndex > 0) {
            this._unwound = true;
          }

          while (nextOp === null && stackIndex > 0) {
            stackIndex -= 1;

            const continuation = this._stack![stackIndex]!;

            this.popStackFrame(stackIndex);

            switch (continuation._ioOpCode) {
              case IOTag.OnSuccessAndFailure: {
                if (this.shouldInterrupt()) {
                  cause = cause.stripFailures;
                } else {
                  nextOp = IO.concrete(continuation.i1(cause));
                }
                break;
              }
              case IOTag.UpdateRuntimeFlags:
                if (!this.ignoreFlagsUpdate(continuation.i0, stackIndex)) {
                  nextOp = this.patchRuntimeFlags(continuation.i0, cause, null);
                }
                break;
            }
          }

          if (nextOp === null) {
            return Exit.failCause(cause);
          }

          op = nextOp;
          break;
        }
        case IOTag.UpdateRuntimeFlags: {
          this.updateLastTrace(op.trace);
          op = this.patchRuntimeFlags(op.i0, null, IO.unit)!;
          break;
        }
        case IOTag.WhileLoop: {
          this.updateLastTrace(op.trace);
          if (op.i0()) {
            stackIndex = this.pushStackFrame(op, stackIndex);
            op         = IO.concrete(op.i1());
          } else {
            op = IO.concrete(IO.unit);
          }
          break;
        }
        case IOTag.YieldNow: {
          this.updateLastTrace(op.trace);
          this._nextEffect = IO.concrete(IO.unit);
          return null;
        }
        case IOTag.Commit: {
          op = IO.concrete(op.commit);
          break;
        }
        case IOTag.External: {
          op = IO.concrete(op.toIO);
          break;
        }
        case null: {
          switch (op._tag) {
            case MaybeTag.Just: {
              op = IO.concrete(IO.succeedNow(op.value));
              break;
            }
            case MaybeTag.Nothing: {
              op = IO.concrete(IO.failNow(new NoSuchElementError()));
              break;
            }
            case EitherTag.Left: {
              op = IO.concrete(IO.failNow(op.left));
              break;
            }
            case EitherTag.Right: {
              op = IO.concrete(IO.succeedNow(op.right));
              break;
            }
            case ExitTag.Failure: {
              op = IO.concrete(IO.failCauseNow(op.cause));
              break;
            }
            case ExitTag.Success: {
              op = IO.concrete(IO.succeedNow(op.value));
              break;
            }
            case "Tag": {
              op = IO.concrete(IO.service(op));
              break;
            }
          }
        }
      }
    }
  }

  setFiberRef<A>(fiberRef: FiberRef<A>, value: A): void {
    this._fiberRefs = this._fiberRefs.updateAs(this.fiberId, fiberRef, value);
    this.syncCachedFiberRef(fiberRef, value);
  }

  setFiberRefs(fiberRefs0: FiberRefs): void {
    this._fiberRefs = fiberRefs0;
    this.syncAllCachedFiberRefs();
  }

  shouldYieldBeforeFork(): boolean {
    if (this._runtimeFlags.cooperativeYielding) {
      this._forksSinceYield += 1;
      return this._forksSinceYield >= MAX_FORKS_BEFORE_YIELD;
    }

    return false;
  }

  start<R>(effect: IO<R, E, A>) {
    let result: Exit<E, A> | null = null;

    if (!this.running) {
      try {
        this.running = true;
        result       = this.evaluateEffect(IO.concrete(effect));
      } finally {
        this.running = false;
        if (this._nextEffect !== null) {
          this.scheduleIfNeeded();
        }
      }
    } else {
      this.scheduleResume(IO.concrete(effect));
    }

    return result;
  }

  startConcurrently(io: IO<any, E, A>): void {
    this.scheduleResume(IO.concrete(io));
  }

  startFork<R>(effect: IO<R, E, A>): void {
    this.scheduleResume(IO.concrete(effect));
  }

  startSuspended(): (io: IO<any, E, A>) => any {
    let alreadyCalled = false;
    const callback    = (io: IO<any, E, A>) => {
      if (!alreadyCalled) {
        alreadyCalled = true;
        this.scheduleResume(IO.concrete(io));
      }
    };

    this._asyncContWith = callback;

    return callback;
  }

  tellInterrupt(cause: Cause<never>): void {
    if (this._exitValue !== null) {
      return;
    }

    this.recordInterrupt(cause);
    this.sendInterruptSignalToAllChildren();
  }

  transferChildren(scope: FiberScope) {
    const children = this._children;
    if (children !== null) {
      const childs   = this.childrenChunk(children);
      this._children = null;
      if (!childs.isEmpty) {
        const flags = this._runtimeFlags;
        for (const child of childs) {
          scope.unsafeAdd(this, flags, child);
        }
      }
    }
  }

  updateFiberRef<A>(fiberRef: FiberRef<A>, f: (a: A) => A): void {
    this.setFiberRef(fiberRef, f(this.getFiberRef(fiberRef)));
  }

  private addInterruptedCause(cause: Cause<never>): void {
    const oldSC = this.getFiberRef(FiberRef.interruptedCause);
    if (oldSC.contains(cause)) {
      return;
    }
    this.setFiberRef(FiberRef.interruptedCause, Cause.sequential(oldSC, cause));
  }

  private awaitUnsafe(trace?: string): UIO<Exit<E, A>> {
    const exitValue = this._exitValue;
    if (exitValue !== null) {
      return Exit.succeed(exitValue);
    } else {
      return IO.asyncInterrupt<never, never, Exit<E, A>>(
        (k) => {
          const cb = (exit: Exit<any, any>) => k(IO.succeedNow(exit));
          this.addObserver(cb);
          return Either.left(IO(this.removeObserver(cb)));
        },
        this.id,
        trace,
      );
    }
  }

  private childrenChunk(children: IterableWeakSet<FiberRuntime<any, any>> | null): Conc<FiberRuntime<any, any>> {
    if (children === null) {
      return Conc.empty();
    }
    const builder = Conc.builder<FiberRuntime<any, any>>();
    children.forEach((child) => {
      if (child !== null && child.isAlive()) {
        builder.append(child);
      }
    });
    return builder.result();
  }

  private endAbruptly(exit: Exit<E, A>): Exit<E, A> | null {
    this._stackSize     = 0;
    this._nextEffect    = null;
    this._asyncContWith = null;
    this._runtimeFlags  = this._runtimeFlags.enable(RuntimeFlag.WindDown);

    // The interpreter itself failed, so wait for children without running another effect.
    const children = this.childrenChunk(this._children);
    this._children = null;
    if (children.isEmpty) {
      this.setExitValue(exit);
      return exit;
    }

    let remaining = children.length;
    const onEnd   = () => {
      if (--remaining === 0) {
        this._currentScheduler.scheduleTask(() => this.endAbruptly(exit));
      }
    };
    for (const child of children) {
      child.addObserver(onEnd);
      child.tellInterrupt(Cause.interrupt(this.id));
    }
    return null;
  }

  private ensureStackCapacity(size: number) {
    const stack       = this._stack!;
    const stackLength = stack.length;
    if (stackLength < size) {
      const newSize  = (size & (size - 1)) == 0 ? size : highestOneBit(size) << 1;
      const newStack = new Array<Continuation>(newSize);
      copyArray(stack, 0, newStack, 0, stackLength);
      this._stack = newStack;
    }
  }

  private evaluateEffect(effect0: IO.Concrete): Exit<E, A> | null {
    this._asyncContWith    = null;
    this._blockingOn       = null;
    this._pendingInterrupt = false;

    this.updateLastTrace(effect0.trace);

    if (this._currentSupervisor !== Supervisor.none) {
      this._currentSupervisor.unsafeOnResume(this);
    }

    if (this._stack === null) {
      this._stack = new Array(INITIAL_STACK_SIZE);
    }

    try {
      let effect: IO.Concrete | null   = effect0;
      let finalExit: Exit<E, A> | null = null;
      let isDefect                     = false;

      while (effect !== null) {
        try {
          if (this.shouldInterrupt()) {
            effect = IO.concrete(IO.failCause(this.getInterruptedCause()));
          }

          const exit = this.runLoop(effect);

          if (exit === null) {
            this._forksSinceYield = 0;
            effect                = null;
          } else {
            this._runtimeFlags = this._runtimeFlags.enable(RuntimeFlag.WindDown);
            const interruption = this.interruptAllChildren();

            if (interruption === null) {
              finalExit = exit;
              effect    = null;
            } else {
              effect   = IO.concrete(interruption.flatMap(() => IO.fromExitNow(exit), this.id.location));
              isDefect = false;
            }
          }
        } catch (t) {
          if (this.isFatal(t)) {
            this.handleFatalError(t);
          }

          const cause = isIOError(t) ? t.cause : Cause.halt(t);

          if (isDefect && !this._unwound) {
            return this.endAbruptly(Exit.failCause(cause) as Exit<E, A>);
          } else {
            effect        = IO.concrete(IO.failCauseNow(cause));
            isDefect      = true;
            this._unwound = false;
          }
        }
      }

      if (finalExit !== null) {
        this.setExitValue(finalExit);
      }
      return finalExit;
    } finally {
      this.gcStack();
      if (this._currentSupervisor !== Supervisor.none) {
        this._currentSupervisor.unsafeOnSuspend(this);
      }
    }
  }

  /**
   * Removes references of entries from the stack higher than the current index
   * so that they can be garbage collected.
   *
   * @note
   *   We only GC up to the {@link STACK_IDX_GC_THRESHOLD} index because
   *   we know that entries in indices higher than that have been auto-gc'd
   *   during the runloop
   * @note
   *   This method MUST be invoked by the fiber itself while it's still running.
   */
  private gcStack(): void {
    const fromIndex = this._stackSize;
    if (fromIndex === 0) {
      this._stack = null;
    } else {
      const stack = this._stack;
      if (stack !== null) {
        const toIndex = Math.min(STACK_IDX_GC_THRESHOLD, stack.length);

        if (fromIndex < toIndex && stack[fromIndex] !== null) {
          stack.fill(null!, fromIndex, toIndex);
        }
      }
    }
  }

  private getParentInterruptCause(): Cause<never> {
    return this._isInterrupted ? this.getInterruptedCause() : Cause.interrupt(this.id);
  }

  private getStatus(): FiberStatus {
    if (this._exitValue !== null) {
      return FiberStatus.done;
    } else if (this.running || this._scheduled || this._nextEffect !== null) {
      return FiberStatus.running(this._runtimeFlags, this._lastTrace);
    } else {
      return FiberStatus.suspended(this._runtimeFlags, this._blockingOn ?? FiberId.none, this._lastTrace);
    }
  }

  private handleFatalError(t: unknown): never {
    return this.getFiberRef(FiberRef.currentReportFatal)(t);
  }

  private ignoreFlagsUpdate(patch: RuntimeFlags.Patch, stackIndex: number): boolean {
    if (patch === enableInterruption && stackIndex > 0) {
      const next = this._stack![stackIndex - 1];
      return next !== undefined && next._ioOpCode === IOTag.UpdateRuntimeFlags && next.i0 === disableInterruption;
    }
    return false;
  }

  private initiateAsync(asyncRegister: (k: (_: IO<any, any, any>) => void) => any): IO.Concrete | null {
    let alreadyCalled = false;

    const callback = (effect: IO<any, any, any>) => {
      if (!alreadyCalled) {
        alreadyCalled = true;
        this.scheduleResume(IO.concrete(effect));
      }
    };

    if (this.isInterruptible()) {
      this._asyncContWith = callback;
    } else {
      this._asyncContWith = null;
    }

    try {
      const sync = asyncRegister(callback);

      if (sync != null) {
        if (!alreadyCalled) {
          alreadyCalled       = true;
          this._asyncContWith = null;
          this._blockingOn    = null;
          return IO.concrete(sync);
        } else {
          this.log(
            () =>
              "Async operation attempted synchronous resumption, but its callback was already invoked; synchronous value will be discarded",
            Cause.empty(),
            Just(LogLevel.Error),
            this.id.location,
          );

          return null;
        }
      } else {
        return null;
      }
    } catch (t) {
      if (this.isFatal(t)) {
        throw t;
      }

      callback(IO.failCauseNow(Cause.halt(t)));

      return null;
    }
  }

  private interruptAllChildren(): UIO<any> | null {
    if (!this.sendInterruptSignalToAllChildren()) {
      this._children = null;
      return null;
    }

    // Keep children visible to emergency cleanup, but only await this interrupted batch.
    const iterator = this.childrenChunk(this._children)[Symbol.iterator]();
    let current    = iterator.next();
    const io       = new IOPrimitive(IOTag.WhileLoop) as any;
    io.i0          = () => !current.done;
    io.i1          = () => current.value.await;
    io.i2          = () => {
      current = iterator.next();
    };

    return io;
  }

  private isInterruptible() {
    return this._runtimeFlags.interruptible;
  }

  private patchRuntimeFlags<R, E, A>(
    patch: RuntimeFlags.Patch,
    cause: Cause<E> | null,
    continueEffect: IO<R, E, A> | null,
  ): IO.Concrete | null {
    const changed          = this.patchRuntimeFlagsOnly(patch);
    const interruptEnabled = patch.isEnabled(RuntimeFlag.Interruption);

    if (changed && interruptEnabled && this.shouldInterrupt()) {
      if (cause !== null) {
        return IO.concrete(IO.failCauseNow(Cause.sequential(cause, this.getInterruptedCause())));
      } else {
        return IO.concrete(IO.failCauseNow(this.getInterruptedCause()));
      }
    } else if (cause !== null) {
      return IO.concrete(IO.failCauseNow(cause));
    } else {
      return IO.concrete(continueEffect!);
    }
  }

  private patchRuntimeFlagsOnly(patch: RuntimeFlags.Patch): boolean {
    const oldFlags = this._runtimeFlags;
    const newFlags = patch.patch(oldFlags);
    const changed  = oldFlags !== newFlags;
    if (changed) {
      if (patch.isEnabled(RuntimeFlag.CurrentFiber)) {
        // TODO
      } else {
        // TODO
      }

      this._runtimeFlags = newFlags;
    }

    return changed;
  }

  /**
   * Sets the `_stackSize` to `nextStackIndex`.
   *
   * This method might also null out the entry in the stack to allow it to be
   * GC'd, but only if the index is >= `FiberRuntime.StackIdxGcThreshold`.
   *
   * This is based on the assumption that when the stack is shallow, the entries
   * in the array will keep being overwritten as the pointer moves up and down.
   */
  private popStackFrame(nextStackIndex: number): void {
    if (nextStackIndex >= STACK_IDX_GC_THRESHOLD) {
      this._stack![nextStackIndex] = null!;
    }
    this._stackSize = nextStackIndex;
  }

  private pushStackFrame(k: Continuation, stackIndex: number): number {
    const newSize = stackIndex + 1;

    this.ensureStackCapacity(newSize);

    this._stack![stackIndex] = k;
    this._stackSize          = newSize;

    return newSize;
  }

  private recordInterrupt(cause: Cause<never>): void {
    this.addInterruptedCause(cause);
    if (this.running) {
      this._pendingInterrupt = true;
    }

    const k = this._asyncContWith;
    if (k !== null) {
      this._asyncContWith = null;
      k(IO.failCauseNow(this.getInterruptedCause()));
    }
  }

  private run(): void {
    this._scheduled = false;
    if (this._exitValue !== null) {
      this._nextEffect = null;
      return;
    }
    const next = this._nextEffect;
    if (next === null) {
      return;
    }
    this._nextEffect = null;
    this.running     = true;
    try {
      this.evaluateEffect(next);
    } finally {
      this.running = false;
      if (this._nextEffect !== null) {
        this.scheduleIfNeeded();
      }
    }
  }

  private scheduleIfNeeded(): void {
    if (!this._scheduled) {
      this._scheduled = true;
      this._currentScheduler.scheduleTask(() => this.run());
    }
  }

  private scheduleResume(effect: IO.Concrete): void {
    if (this._exitValue !== null) {
      return;
    }
    this._nextEffect = effect;
    if (!this.running) {
      this.scheduleIfNeeded();
    }
  }

  private sendInterruptSignalToAllChildren(): boolean {
    if (this._children === null) {
      return false;
    }
    let told = false;
    const pending: Array<FiberRuntime<any, any>> = [this];
    while (pending.length > 0) {
      const parent = pending.pop()!;
      for (const child of parent._children!) {
        if (child !== null && child.isAlive()) {
          child.recordInterrupt(Cause.interrupt(parent.id));
          told = true;
          if (child._children !== null) {
            pending.push(child);
          }
        }
      }
    }
    return told;
  }

  private setExitValue(exit: Exit<E, A>): void {
    this._exitValue = exit;
    if (this._lifecycleSupervisor !== Supervisor.none) {
      try {
        this._lifecycleSupervisor.unsafeOnEnd(exit, this);
      } catch (t) {
        if (this.isFatal(t)) {
          this.handleFatalError(t);
        }
      }
    }

    const observers = this._observers;
    this._observers = null;
    if (observers !== null) {
      for (const observer of observers) {
        try {
          observer(exit);
        } catch (t) {
          if (this.isFatal(t)) {
            this.handleFatalError(t);
          }
        }
      }
    }
  }

  private shouldInterrupt() {
    return this.isInterruptible() && this.isInterrupted();
  }

  private syncAllCachedFiberRefs(): void {
    if (this._fiberRefs.unFiberRefs.isEmpty) {
      this._maxFiberOps       = FiberRef.currentMaxFiberOps.initial;
      this._currentScheduler  = FiberRef.currentScheduler.initial;
      this._currentSupervisor = Supervisor.none;
      this._isInterrupted     = false;
      return;
    }
    this._maxFiberOps       = this.getFiberRef(FiberRef.currentMaxFiberOps);
    this._currentScheduler  = this.getFiberRef(FiberRef.currentScheduler);
    this._currentSupervisor = this.getFiberRef(FiberRef.currentSupervisor);
    this._isInterrupted     = !this.getFiberRef(FiberRef.interruptedCause).isEmpty;
  }

  private syncCachedFiberRef(fiberRef: FiberRef<any>, value: any): void {
    if (fiberRef === FiberRef.currentMaxFiberOps) {
      this._maxFiberOps = value;
    } else if (fiberRef === FiberRef.currentScheduler) {
      this._currentScheduler = value;
    } else if (fiberRef === FiberRef.currentSupervisor) {
      this._currentSupervisor = value;
    } else if (fiberRef === FiberRef.interruptedCause) {
      this._isInterrupted = !(value as Cause<never>).isEmpty;
    }
  }

  private updateLastTrace(newTrace?: string): void {
    if (newTrace != null && newTrace !== "" && this._lastTrace !== newTrace) {
      this._lastTrace = newTrace;
    }
  }
}

export function highestOneBit(i: number) {
  i |= i >> 1;
  i |= i >> 2;
  i |= i >> 4;
  i |= i >> 8;
  i |= i >> 16;
  return i - (i >>> 1);
}

function copyArray<A>(
  source: ArrayLike<A>,
  sourcePos: number,
  dest: Array<A> | Uint8Array,
  destPos: number,
  length: number,
): void {
  const j = Math.min(source.length, sourcePos + length);
  for (let i = sourcePos; i < j; i++) {
    dest[destPos + i - sourcePos] = source[i]!;
  }
}
