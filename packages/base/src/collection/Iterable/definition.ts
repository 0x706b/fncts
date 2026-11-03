declare global {
  /**
   * @tsplus type fncts.Iterable
   * @tsplus companion fncts.IterableOps
   */
  export interface Iterable<T> {}
}

/**
 * @tsplus type fncts.IterableOps
 */
export interface IterableOps {}

export const Iterable: IterableOps = {};
