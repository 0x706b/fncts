import { concrete } from "@fncts/io/FiberRef/definition";

/**
 * @@ fluent fncts.io.FiberRef modify
 */
export function modify<A, B>(self: FiberRef<A>, f: (a: A) => readonly [B, A], __tsplusTrace?: string): UIO<B> {
  concrete(self);
  return IO.withFiberRuntime((fiber) =>
    IO(() => {
      const [result, newValue] = f(fiber.getFiberRef(self));
      fiber.setFiberRef(self, newValue);
      return result;
    }),
  );
}

/**
 * @@ fluent fncts.io.FiberRef update
 */
export function update<A>(fiberRef: FiberRef<A>, f: (a: A) => A, __tsplusTrace?: string): UIO<void> {
  return fiberRef.modify((a) => [undefined, f(a)]);
}

/**
 * @@ fluent fncts.io.FiberRef set
 */
export function set<A>(fiberRef: FiberRef<A>, a: A, __tsplusTrace?: string): UIO<void> {
  return fiberRef.modify(() => [undefined, a]);
}

/**
 * @@ getter fncts.io.FiberRef get
 */
export function get<A>(fiberRef: FiberRef<A>, __tsplusTrace?: string): UIO<A> {
  return fiberRef.modify((a) => [a, a]);
}

/**
 * @@ fluent fncts.io.FiberRef getAndSet
 */
export function getAndSet<A>(fiberRef: FiberRef<A>, a: A, __tsplusTrace?: string): UIO<A> {
  return fiberRef.modify((v) => [v, a]);
}

/**
 * @@ fluent fncts.io.FiberRef getAndUpdate
 */
export function getAndUpdate<A>(fiberRef: FiberRef<A>, f: (a: A) => A, __tsplusTrace?: string): UIO<A> {
  return fiberRef.modify((a) => [a, f(a)]);
}

/**
 * @@ fluent fncts.io.FiberRef getAndUpdateJust
 */
export function getAndUpdateJust<A>(fiberRef: FiberRef<A>, f: (a: A) => Maybe<A>, __tsplusTrace?: string): UIO<A> {
  return fiberRef.modify((a) => [a, f(a).getOrElse(a)]);
}

/**
 * Returns an `IO` that runs with `value` bound to the current fiber.
 *
 * Guarantees that fiber data is properly restored via `bracket`.
 *
 * @@ fluent fncts.io.FiberRef locally
 */
export function locally<A>(fiberRef: FiberRef<A>, value: A, __tsplusTrace?: string) {
  return <R1, E1, B>(use: IO<R1, E1, B>): IO<R1, E1, B> =>
    IO.withFiberRuntime((fiberState) => {
      const oldValue = fiberState.getFiberRef(fiberRef);
      fiberState.setFiberRef(fiberRef, value);
      return use.ensuring(IO.succeed(fiberState.setFiberRef(fiberRef, oldValue)));
    });
}

/**
 * Returns an `IO` that runs with `f` applied to the current fiber.
 *
 * Guarantees that fiber data is properly restored via `bracket`.
 *
 * @@ fluent fncts.io.FiberRef locallyWith
 */
export function locallyWith<A>(self: FiberRef<A>, f: (a: A) => A, __tsplusTrace?: string) {
  return <R1, E1, B>(use: IO<R1, E1, B>): IO<R1, E1, B> => self.getWith((a) => self.locally(f(a))(use));
}

/**
 * @@ fluent fncts.io.FiberRef getWith
 */
export function getWith<A, R, E, B>(
  fiberRef: FiberRef<A>,
  f: (a: A) => IO<R, E, B>,
  __tsplusTrace?: string,
): IO<R, E, B> {
  return fiberRef.get.flatMap(f);
}

/**
 * @@ getter fncts.io.FiberRef remove
 */
export function remove<A>(self: FiberRef<A>, __tsplusTrace?: string): UIO<void> {
  return IO.withFiberRuntime((fiberState) => {
    fiberState.deleteFiberRef(self);
    return IO.unit;
  });
}
