import { withScope } from "@fncts/io/Push/internal";

type ScopedFork = <R, E, A>(io: IO<R, E, A>) => IO<R | Scope, never, Fiber.Runtime<E, A>>;

type Fork = <R>(io: IO<R, never, void>) => IO<R | Scope, never, void>;

/**
 * @@ type fncts.io.Push.FlattenStrategy
 * @@ companion fncts.io.Push.FlattenStrategyOps
 */
export interface FlattenStrategy {
  withFork<R>(
    f: (fork: Fork, scope: Scope) => IO<R, never, void>,
    executionStrategy: ExecutionStrategy,
  ): IO<R | Scope, never, void>;
}

function withScopedFork<R, E, A>(
  f: (fork: ScopedFork, scope: Scope.Closeable) => IO<R, E, A>,
  executionStrategy: ExecutionStrategy,
): IO<R | Scope, E, A> {
  return withScope((scope) => f((io) => io.forkIn(scope), scope), executionStrategy);
}

/**
 * @@ static fncts.io.Push.FlattenStrategyOps Switch
 */
export const SwitchStrategy: FlattenStrategy = {
  withFork<R>(
    f: (fork: Fork, scope: Scope) => IO<R, never, void>,
    executionStrategy: ExecutionStrategy,
  ): IO<R | Scope, never, void> {
    return withScopedFork(
      (fork, scope) =>
        Ref.Synchronized.make<Fiber<never, void>>(Fiber.unit).flatMap(
          (ref) =>
            f((io) => ref.updateIO((fiber) => fiber.interrupt > fork(io)), scope) >
            ref.get.flatMap((fiber) => fiber.join),
        ),
      executionStrategy,
    );
  },
};

/**
 * @@ static fncts.io.Push.FlattenStrategyOps Exhaust
 */
export const ExhaustStrategy: FlattenStrategy = {
  withFork<R>(
    f: (fork: Fork, scope: Scope) => IO<R, never, void>,
    executionStrategy: ExecutionStrategy,
  ): IO<R | Scope, never, void> {
    return withScopedFork(
      (fork, scope) =>
        Ref.Synchronized.make<Fiber.Runtime<never, void> | null>(null).flatMap(
          (ref) =>
            f(
              (io) =>
                ref.updateIO((fiber) => {
                  if (fiber) {
                    return IO.succeedNow(fiber);
                  } else {
                    return fork(io.onExit(() => ref.set(null)));
                  }
                }),
              scope,
            ) >
            ref.get.flatMap((fiber) => {
              if (fiber) {
                return fiber.join;
              } else {
                return IO.unit;
              }
            }),
        ),
      executionStrategy,
    );
  },
};

/**
 * @@ static fncts.io.Push.FlattenStrategyOps Unbounded
 */
export const UnboundedStrategy = {
  withFork<R>(
    f: (fork: Fork, scope: Scope) => IO<R, never, void>,
    executionStrategy: ExecutionStrategy,
  ): IO<R | Scope, never, void> {
    return withScope(
      (scope) =>
        scope.extend(
          FiberSet.make<never, void>().flatMap(
            (fiberSet) => f((io) => fiberSet.run(io).asUnit, scope) > Fiber.joinAll(fiberSet),
          ),
        ),
      executionStrategy,
    );
  },
} satisfies FlattenStrategy;

/**
 * @@ static fncts.io.Push.FlattenStrategyOps Bounded
 */
export function makeBounded(capacity: number): FlattenStrategy {
  if (!Number.isSafeInteger(capacity) || capacity <= 0) {
    throw new RangeError(`capacity must be a positive safe integer, received ${capacity}`);
  }
  return new BoundedStrategy(capacity);
}

class BoundedStrategy implements FlattenStrategy {
  constructor(readonly capacity: number) {}

  withFork<R>(
    f: (fork: Fork, scope: Scope) => IO<R, never, void>,
    executionStrategy: ExecutionStrategy,
  ): IO<R | Scope, never, void> {
    return withScope(
      (scope) =>
        scope.extend(
          Do((Δ) => {
            const semaphore = Δ(Semaphore.make(this.capacity));
            const fiberSet  = Δ(FiberSet.make<never, void>());
            Δ(f((io) => fiberSet.run(semaphore.withPermit(io)).asUnit, scope));
            Δ(Fiber.joinAll(fiberSet));
          }),
        ),
      executionStrategy,
    );
  }
}
