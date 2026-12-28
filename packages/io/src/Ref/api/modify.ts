import type { PRef } from "../definition.js";

import { tuple } from "@fncts/base/data/function";

import { concrete } from "../definition.js";

/**
 * Atomically modifies the `Ref` with the specified function, which
 * computes a return value for the modification. This is a more powerful
 * version of `update`.
 *
 * @@ fluent fncts.io.Ref modify
 * @@ fluent fncts.io.Ref.Synchronized modify
 */
export function modify<RA, RB, EA, EB, B, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  f: (a: A) => readonly [B, A],
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, B> {
  concrete(self);
  return self.modify(f);
}

/**
 * Atomically modifies the `Ref` with the specified partial function,
 * which computes a return value for the modification if the function is
 * defined on the current value otherwise it returns a default value. This
 * is a more powerful version of `updateJust`.
 *
 * @@ fluent fncts.io.Ref modifyJust
 * @@ fluent fncts.io.Ref.Synchronized modifyJust
 */
export function modifyJust<RA, RB, EA, EB, A, B>(
  self: PRef<RA, RB, EA, EB, A, A>,
  def: B,
  f: (a: A) => Maybe<readonly [B, A]>,
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, B> {
  return self.modify((a) => f(a).getOrElse(tuple(def, a)));
}

/**
 * Atomically writes the specified value to the `Ref`, returning the value
 * immediately before modification.
 *
 * @@ fluent fncts.io.Ref getAndSet
 * @@ fluent fncts.io.Ref.Synchronized getAndSet
 */
export function getAndSet<RA, RB, EA, EB, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  a: A,
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, A> {
  return self.modify((a0) => tuple(a0, a));
}

/**
 * Atomically modifies the `Ref` with the specified function, returning
 * the value immediately before modification.
 *
 * @@ fluent fncts.io.Ref getAndUpdate
 * @@ fluent fncts.io.Ref.Synchronized getAndUpdate
 */
export function getAndUpdate<RA, RB, EA, EB, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  f: (a: A) => A,
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, A> {
  return self.modify((a0) => tuple(a0, f(a0)));
}

/**
 * Atomically modifies the `Ref` with the specified partial function,
 * returning the value immediately before modification. If the function is
 * undefined on the current value it doesn't change it.
 *
 * @@ fluent fncts.io.Ref getAndUpdateJust
 * @@ fluent fncts.io.Ref.Synchronized getAndUpdateJust
 */
export function getAndUpdateJust<RA, RB, EA, EB, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  f: (a: A) => Maybe<A>,
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, A> {
  return self.modify((a0) => tuple(a0, f(a0).getOrElse(a0)));
}

/**
 * Atomically modifies the `Ref` with the specified function.
 *
 * @@ fluent fncts.io.Ref update
 * @@ fluent fncts.io.Ref.Synchronized update
 */
export function update<RA, RB, EA, EB, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  f: (a: A) => A,
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, void> {
  return self.modify((a0) => tuple(undefined, f(a0)));
}

/**
 * Atomically modifies the `Ref` with the specified function and returns
 * the updated value.
 *
 * @@ fluent fncts.io.Ref updateAndGet
 * @@ fluent fncts.io.Ref.Synchronized updateAndGet
 */
export function updateAndGet<RA, RB, EA, EB, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  f: (a: A) => A,
  __tsplusTrace?: string,
) {
  return self.modify((a0) => {
    const r = f(a0);
    return tuple(r, r);
  });
}

/**
 * Atomically modifies the `Ref` with the specified partial function. If
 * the function is undefined on the current value it doesn't change it.
 *
 * @@ fluent fncts.io.Ref updateJust
 * @@ fluent fncts.io.Ref.Synchronized updateJust
 */
export function updateJust<RA, RB, EA, EB, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  f: (a: A) => Maybe<A>,
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, void> {
  return self.modify((a0) => tuple(undefined, f(a0).getOrElse(a0)));
}

/**
 * Atomically modifies the `Ref` with the specified partial function. If
 * the function is undefined on the current value it returns the old value
 * without changing it.
 *
 * @@ fluent fncts.io.Ref updateJustAndGet
 * @@ fluent fncts.io.Ref.Synchronized updateJustAndGet
 */
export function updateJustAndGet<RA, RB, EA, EB, A>(
  self: PRef<RA, RB, EA, EB, A, A>,
  f: (a: A) => Maybe<A>,
  __tsplusTrace?: string,
): IO<RA | RB, EA | EB, A> {
  return self.modify((a0) => {
    const r = f(a0).getOrElse(a0);
    return tuple(r, r);
  });
}
