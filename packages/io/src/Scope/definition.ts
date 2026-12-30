import type { Finalizer } from "./Finalizer.js";

export const ScopeTypeId = Symbol.for("fncts.io.Scope");
export type ScopeTypeId = typeof ScopeTypeId;

/**
 * @@ type fncts.io.Scope
 * @@ companion fncts.io.ScopeOps
 */
export abstract class Scope {
  readonly [ScopeTypeId]: ScopeTypeId = ScopeTypeId;
  abstract addFinalizerExit(finalizer: Finalizer): UIO<void>;
  abstract forkWith(executionStrategy: Lazy<ExecutionStrategy>): UIO<Scope.Closeable>;
  executionStrategy: ExecutionStrategy = ExecutionStrategy.sequential;
}

/**
 * @@ type fncts.io.Scope.Closeable
 * @@ companion fncts.io.Scope.CloseableOps
 */
export abstract class Closeable extends Scope {
  abstract close(exit: Lazy<Exit<any, any>>): UIO<void>;
}

type Closeable_ = Closeable;

export declare namespace Scope {
  type Closeable = Closeable_;
}

/**
 * @@ static fncts.io.ScopeOps Tag
 */
export const ScopeTag = Tag<Scope>("fncts.io.Scope");
