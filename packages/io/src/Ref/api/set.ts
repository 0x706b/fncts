import type { PRef } from "../definition.js";

import { concrete } from "../definition.js";

/**
 * Writes a new value to the `Ref`, with a guarantee of immediate
 * consistency (at some cost to performance).
 *
 * @@ fluent fncts.io.Ref set
 * @@ fluent fncts.io.Ref.Synchronized set
 */
export function set<RA, RB, EA, EB, B, A>(
  self: PRef<RA, RB, EA, EB, A, B>,
  a: A,
  __tsplusTrace?: string,
): IO<RA, EA, void> {
  concrete(self);
  return self.set(a);
}
