declare global {
  /** @@ type fncts.ReadonlyArray */
  export interface ReadonlyArray<T> {}
  /** @@ type fncts.Array */
  export interface Array<T> {}
}

/**
 * @@ fluent fncts.Array groupBy
 * @@ fluent fncts.ReadonlyArray groupBy
 */
export function groupBy<A, K extends PropertyKey>(
  self: ReadonlyArray<A>,
  f: (a: A) => K,
): Record<K, ReadonlyArray<A>> {
  const out = {} as Record<K, Array<A>>;
  for (let i = 0; i < self.length; i++) {
    const a = self[i]!;
    const k = f(a);
    (out[k] ??= []).push(a);
  }
  return out;
}
