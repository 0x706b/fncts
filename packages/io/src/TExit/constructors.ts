import { Fail, Halt, Interrupt, Retry, Succeed } from "./definition.js";

/**
 * @@ static fncts.TExitOps unit
 */
export const unit: TExit<never, void> = new Succeed(undefined);

/**
 * @@ static fncts.TExitOps succeed
 */
export function succeed<E = never, A = never>(a: A): TExit<E, A> {
  return new Succeed(a);
}

/**
 * @@ static fncts.TExitOps fail
 */
export function fail<E = never, A = never>(e: E): TExit<E, A> {
  return new Fail(e);
}

/**
 * @@ static fncts.TExitOps halt
 */
export function halt(e: unknown): TExit<never, never> {
  return new Halt(e);
}

/**
 * @@ static fncts.TExitOps retry
 */
export const retry: TExit<never, never> = new Retry();

/**
 * @@ static fncts.TExitOps interrupt
 */
export function interrupt(fiberId: FiberId): TExit<never, never> {
  return new Interrupt(fiberId);
}
