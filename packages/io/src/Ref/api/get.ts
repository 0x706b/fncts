import type { PRef } from "../definition.js";

import { concrete } from "../definition.js";

/**
 * Reads the value from the `Ref`.
 *
 * @@ getter fncts.io.Ref get
 * @@ getter fncts.io.Ref.Synchronized get
 */
export function get<RA, RB, EA, EB, A, B>(self: PRef<RA, RB, EA, EB, A, B>, __tsplusTrace?: string): IO<RB, EB, B> {
  concrete(self);
  return self.get;
}
