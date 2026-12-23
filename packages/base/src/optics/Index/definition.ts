import type { Optional } from "@fncts/base/optics/Optional";

/**
 * @@ type fncts.optics.Index
 */
export interface Index<S, I, A> {
  readonly index: (i: I) => Optional<S, A>;
}

export type IndexMin<S, I, A> = Index<S, I, A>;

/**
 * @@ type fncts.optics.IndexOps
 */
export interface IndexOps {}

export const Index: IndexOps = {};

/**
 * @@ static fncts.optics.IndexOps __call
 */
export function makeIndex<S, I, A>(F: IndexMin<S, I, A>): Index<S, I, A> {
  return { index: F.index };
}
