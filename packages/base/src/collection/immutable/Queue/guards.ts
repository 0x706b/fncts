import type { Queue } from "./definition.js";

/**
 * @@ getter fncts.ImmutableQueue isEmpty
 */
export function isEmpty<A>(self: Queue<A>): boolean {
  return self._in.isEmpty() && self._out.isEmpty();
}

/**
 * @@ getter fncts.ImmutableQueue isNonEmpty
 */
export function isNonEmpty<A>(self: Queue<A>): boolean {
  return !self.isEmpty;
}
