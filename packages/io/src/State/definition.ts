import type { StateInternal } from "./internal.js";

import { StateVariance } from "./internal.js";
import { StateTypeId } from "./internal.js";

/**
 * @@ type fncts.io.State
 * @@ companion fncts.io.StateOps
 */
export abstract class State<S> {
  readonly [StateTypeId]: StateTypeId = StateTypeId;
  declare [StateVariance]: {
    readonly _S: (_: S) => S;
  };
}

/**
 * @@ macro remove
 */
export function concrete<A>(_: State<A>): asserts _ is StateInternal<A> {
  //
}
