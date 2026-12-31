/**
 * An asynchronous semaphore, which is a generalization of a mutex. Semaphores
 * have a certain number of permits, which can be held and released
 * concurrently by different tasks. Attempts to acquire more permits than
 * available result in the acquiring fiber being suspended until the specified
 * number of permits become available.
 *
 * @@ type fncts.io.Semaphore
 * @@ companion fncts.io.SemaphoreOps
 */
export abstract class Semaphore {
  /**
   * Returns the number of available permits.
   */
  abstract available(__tsplusTrace?: string): UIO<number>;

  /**
   * Returns the number of fibers currently waiting to acquire permits.
   */
  abstract awaiting(__tsplusTrace?: string): UIO<number>;

  /**
   * Attempts to acquire `permits` without waiting, runs `io`, and releases the
   * permits on completion. Returns `Just(result)` if the permits were acquired
   * (or `permits === 0`), `Nothing()` otherwise, and halts with
   * `IllegalArgumentError` if `permits < 0`.
   */
  abstract tryWithPermits(permits: number): <R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string) => IO<R, E, Maybe<A>>;

  /**
   * Attempts to acquire a single permit without waiting, runs `io`, and
   * releases the permit on completion. Delegates to `tryWithPermits(1)(io)`.
   */
  tryWithPermit<R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string): IO<R, E, Maybe<A>> {
    return this.tryWithPermits(1)(io);
  }

  /**
   * Executes the specified effect, acquiring the specified number of permits
   * immediately before the effect begins execution and releasing them
   * immediately after the effect completes execution, whether by success,
   * failure, defect, or interruption.
   */
  abstract withPermits(permits: number): <R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string) => IO<R, E, A>;

  /**
   * Executes the specified effect, acquiring a single permit immediately before
   * the effect begins execution and releasing it immediately after the effect
   * completes execution. Delegates to `withPermits(1)(io)`.
   */
  withPermit<R, E, A>(io: IO<R, E, A>, __tsplusTrace?: string): IO<R, E, A> {
    return this.withPermits(1)(io);
  }

  /**
   * Acquires the specified number of permits for the lifetime of the current
   * `Scope` and releases them when the scope closes.
   */
  abstract withPermitsScoped(permits: number, __tsplusTrace?: string): IO<Scope, never, void>;

  /**
   * Acquires a single permit for the lifetime of the current `Scope` and
   * releases it when the scope closes. Delegates to `withPermitsScoped(1)`.
   */
  withPermitScoped(__tsplusTrace?: string): IO<Scope, never, void> {
    return this.withPermitsScoped(1);
  }
}
