import type { Pending } from "./State.js";
import type { Canceler } from "@fncts/io/IO";

import { Done, FutureStateTag } from "./State.js";

/**
 * Exits the future with the specified exit, which will be propagated to all
 * fibers waiting on the value of the future.
 *
 * @@ fluent fncts.io.Future done
 */
export function done<E, A>(future: Future<E, A>, exit: Exit<E, A>, __tsplusTrace?: string): UIO<boolean> {
  return future.fulfillWith(IO.fromExitNow(exit));
}

/**
 * Fails the future with the specified error, which will be propagated to all
 * fibers waiting on the value of the future.
 *
 * @@ fluent fncts.io.Future fail
 */
export function fail<A, E>(future: Future<E, A>, e: E, __tsplusTrace?: string): UIO<boolean> {
  return future.fulfillWith(IO.failNow(e));
}

/**
 * Halts the future with the specified cause, which will be propagated to all
 * fibers waiting on the value of the future.
 *
 * @@ fluent fncts.io.Future failCause
 */
export function failCause<A, E>(future: Future<E, A>, cause: Cause<E>, __tsplusTrace?: string): UIO<boolean> {
  return future.fulfillWith(IO.failCauseNow(cause));
}

/**
 * Completes the future with the result of the specified effect. If the
 * future has already been completed, the method will produce false.
 *
 * Note that `Future.fulfillWith` will be much faster, so consider using
 * that if you do not need to memoize the result of the specified effect.
 *
 * @@ fluent fncts.io.Future fulfill
 */
export function fulfill<R, E, A>(future: Future<E, A>, io: IO<R, E, A>, __tsplusTrace?: string): IO<R, never, boolean> {
  return IO.uninterruptibleMask((restore) => restore(io).result.flatMap((exit) => future.done(exit)));
}

/**
 * Completes the future with the specified effect. If the future has
 * already been completed, the method will produce false.
 *
 * Note that since the future is completed with an IO, the effect will
 * be evaluated each time the value of the future is retrieved through
 * combinators such as `wait`, potentially producing different results if
 * the effect produces different results on subsequent evaluations. In this
 * case te meaning of the "exactly once" guarantee of `Future` is that the
 * future can be completed with exactly one effect. For a version that
 * completes the future with the result of an IO see
 * `Future.fulfill`.
 *
 * @@ fluent fncts.io.Future fulfillWith
 */
export function fulfillWith<E, A>(future: Future<E, A>, io: FIO<E, A>, __tsplusTrace?: string): UIO<boolean> {
  return IO(future.unsafeFulfill(io));
}

/**
 * Kills the future with the specified error, which will be propagated to all
 * fibers waiting on the value of the future.
 *
 * @@ fluent fncts.io.Future halt
 */
export function halt<E, A>(future: Future<E, A>, defect: unknown, __tsplusTrace?: string): UIO<boolean> {
  return future.fulfillWith(IO.haltNow(defect));
}

/**
 * Completes the future with interruption. This will interrupt all fibers
 * waiting on the value of the future as by the fiber calling this method.
 *
 * @@ getter fncts.io.Future interrupt
 */
export function interrupt<E, A>(future: Future<E, A>, __tsplusTrace?: string): UIO<boolean> {
  return IO.fiberId.flatMap((id) => future.fulfillWith(IO.interruptAs(id)));
}

/**
 * Completes the future with interruption. This will interrupt all fibers
 * waiting on the value of the future as by the specified fiber.
 *
 * @@ fluent fncts.io.Future interruptAs
 */
export function interruptAs<E, A>(future: Future<E, A>, id: FiberId, __tsplusTrace?: string): UIO<boolean> {
  return future.fulfillWith(IO.interruptAs(id));
}

function interruptJoiner<E, A>(
  future: Future<E, A>,
  joiner: (a: FIO<E, A>) => void,
  __tsplusTrace?: string,
): Canceler<never> {
  return IO.succeed(() => {
    future.state.concrete();
    switch (future.state._tag) {
      case FutureStateTag.Done: {
        break;
      }
      default: {
        future.state = future.state.remove(joiner);
        break;
      }
    }
  });
}

/**
 * Checks for completion of this Future. Produces true if this future has
 * already been completed with a value or an error and false otherwise.
 *
 * @@ getter fncts.io.Future isDone
 */
export function isDone<E, A>(future: Future<E, A>, __tsplusTrace?: string): UIO<boolean> {
  future.state.concrete();
  return IO.succeed(future.state._tag === FutureStateTag.Done);
}

/**
 * Checks for completion of this Future. Returns the result effect if this
 * future has already been completed or a `None` otherwise.
 *
 * @@ getter fncts.io.Future poll
 */
export function poll<E, A>(future: Future<E, A>, __tsplusTrace?: string): UIO<Maybe<FIO<E, A>>> {
  return IO(() => {
    future.state.concrete();
    switch (future.state._tag) {
      case FutureStateTag.Done: {
        return Just(future.state.value);
      }
      default: {
        return Nothing();
      }
    }
  });
}

/**
 * Completes the future with the specified value.
 *
 * @@ fluent fncts.io.Future succeed
 */
export function succeed_<E, A>(future: Future<E, A>, a: A, __tsplusTrace?: string): UIO<boolean> {
  return future.fulfillWith(IO.succeedNow(a));
}

/**
 * Completes the future with the specified value.
 *
 * @@ fluent fncts.io.Future succeed
 */
export function succeedVoid_<E>(future: Future<E, void>, a: void, __tsplusTrace?: string): UIO<boolean> {
  return succeed_(future, a, __tsplusTrace);
}

/**
 * Retrieves the value of the future, suspending the fiber running the action
 * until the result is available.
 *
 * @@ fluent fncts.io.Future unsafeDone
 */
export function unsafeDone<E, A>(future: Future<E, A>, io: FIO<E, A>, __tsplusTrace?: string): void {
  future.unsafeFulfill(io);
}

/**
 * @@ fluent fncts.io.Future unsafeFulfill
 */
export function unsafeFulfill<E, A>(future: Future<E, A>, io: FIO<E, A>): boolean {
  future.state.concrete();

  switch (future.state._tag) {
    case FutureStateTag.Link:
    case FutureStateTag.Empty: {
      const pending: Pending<E, A> = future.state;
      future.state                 = new Done(io);
      pending.complete(io);
      return true;
    }
    default: {
      return false;
    }
  }
}

/**
 * @@ fluent fncts.io.Future unsafeSucceed
 */
export function unsafeSucceed<A>(future: Future<never, A>, a: A, __tsplusTrace?: string): boolean {
  return future.unsafeFulfill(IO.succeedNow(a));
}

/**
 * Retrieves the value of the future, suspending the fiber running the action
 * until the result is available.
 *
 * @@ getter fncts.io.Future await
 */
export function wait<E, A>(future: Future<E, A>, __tsplusTrace?: string): IO<never, E, A> {
  return IO.defer(() => {
    future.state.concrete();
    switch (future.state._tag) {
      case FutureStateTag.Done: {
        return future.state.value;
      }
      default: {
        return IO.asyncInterrupt<never, E, A>((k) => {
          future.state.concrete();
          switch (future.state._tag) {
            case FutureStateTag.Done: {
              k(future.state.value);
              break;
            }
            default: {
              future.state = future.state.add(k);
              break;
            }
          }

          return Either.left(interruptJoiner(future, k));
        }, future.blockingOn);
      }
    }
  });
}
