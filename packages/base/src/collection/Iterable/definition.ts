declare global {
  /**
   * @@ type fncts.Iterable
   * @@ companion fncts.IterableOps
   */
  export interface Iterable<T> {}
}

/**
 * @@ type fncts.IterableOps
 */
export interface IterableOps {}

export const Iterable: IterableOps = {};
