import type { Journal } from "../STM/internal/Journal.js";
import type { PTRef } from "../TRef/definition.js";

import { concrete } from "../TRef/definition.js";

/**
 * Retrieves the value of the `TRef`.
 *
 * @@ getter fncts.io.TRef get
 */
export function get<EA, EB, A, B>(self: PTRef<EA, EB, A, B>, __tsplusTrace?: string): STM<never, EB, B> {
  concrete(self);
  return self.get;
}

/**
 * Updates the value of the variable, returning a function of the specified
 * value.
 *
 * @@ fluent fncts.io.TRef modify
 */
export function modify<E, A, B>(
  self: PTRef<E, E, A, A>,
  f: (a: A) => readonly [B, A],
  __tsplusTrace?: string,
): STM<never, E, B> {
  concrete(self);
  return self.modify(f);
}

/**
 * Sets the value of the `TRef`.
 *
 * @@ fluent fncts.io.TRef set
 */
export function set<EA, EB, B, A>(self: PTRef<EA, EB, A, B>, a: A, __tsplusTrace?: string): STM<never, EA, void> {
  concrete(self);
  return self.set(a);
}

/**
 * Unsafely retrieves the value of the `TRef`.
 *
 * @@ fluent fncts.io.TRef unsafeGet
 */
export function unsafeGet<EA, EB, A, B>(self: PTRef<EA, EB, A, B>, journal: Journal, __tsplusTrace?: string): A {
  concrete(self);
  return self.unsafeGet(journal);
}

/**
 * Updates the value of the variable, returning a function of the specified
 * value.
 *
 * @@ fluent fncts.io.TRef modifyJust
 */
export function modifyJust<E, A, B>(
  self: PTRef<E, E, A, A>,
  b: B,
  f: (a: A) => Maybe<readonly [B, A]>,
  __tsplusTrace?: string,
): STM<never, E, B> {
  return self.modify((a) => f(a).getOrElse([b, a]));
}

/**
 * Sets the value of the `TRef` and returns the old value.
 *
 * @@ fluent fncts.io.TRef getAndSet
 */
export function getAndSet<E, A>(self: PTRef<E, E, A, A>, a: A, __tsplusTrace?: string): STM<never, E, A> {
  concrete(self);
  return self.modify((oldA) => [oldA, a]);
}

/**
 * Updates the value of the variable and returns the old value.
 *
 * @@ fluent fncts.io.TRef getAndUpdate
 */
export function getAndUpdate<E, A>(self: PTRef<E, E, A, A>, f: (a: A) => A, __tsplusTrace?: string): STM<never, E, A> {
  concrete(self);
  return self.modify((_) => [_, f(_)]);
}

/**
 * Updates some values of the variable but leaves others alone, returning the
 * old value.
 *
 * @@ fluent fncts.io.TRef getAndUpdateJust
 */
export function getAndUpdateJust<E, A>(
  self: PTRef<E, E, A, A>,
  f: (a: A) => Maybe<A>,
  __tsplusTrace?: string,
): STM<never, E, A> {
  concrete(self);
  return self.modify((a) =>
    f(a).match(
      () => [a, a],
      (v) => [a, v],
    ),
  );
}

/**
 * Updates the value of the variable.
 *
 * @@ fluent fncts.io.TRef update
 */
export function update<E, A>(self: PTRef<E, E, A, A>, f: (a: A) => A, __tsplusTrace?: string): STM<never, E, void> {
  concrete(self);
  return self.modify((a) => [undefined, f(a)]);
}

/**
 * Updates some values of the variable but leaves others alone.
 *
 * @@ fluent fncts.io.TRef updateJust
 */
export function updateJust<E, A>(
  self: PTRef<E, E, A, A>,
  f: (a: A) => Maybe<A>,
  __tsplusTrace?: string,
): STM<never, E, void> {
  return self.update((a) => f(a).getOrElse(a));
}

/**
 * Updates the value of the variable and returns the new value.
 *
 * @@ fluent fncts.io.TRef updateAndGet
 */
export function updateAndGet<E, A>(self: PTRef<E, E, A, A>, f: (a: A) => A, __tsplusTrace?: string): STM<never, E, A> {
  concrete(self);
  return self.modify((a) => {
    const newValue = f(a);
    return [newValue, newValue];
  });
}

/**
 * Updates some values of the variable but leaves others alone.
 *
 * @@ fluent fncts.io.TRef updateJustAndGet
 */
export function updateJustAndGet<E, A>(
  self: PTRef<E, E, A, A>,
  f: (a: A) => Maybe<A>,
  __tsplusTrace?: string,
): STM<never, E, A> {
  return self.updateAndGet((a) => f(a).getOrElse(a));
}

/**
 * @@ fluent fncts.io.TRef unsafeSet
 */
export function unsafeSet<EA, EB, B, A>(
  self: PTRef<EA, EB, A, B>,
  journal: Journal,
  a: A,
  __tsplusTrace?: string,
): void {
  concrete(self);
  return self.unsafeSet(journal, a);
}
