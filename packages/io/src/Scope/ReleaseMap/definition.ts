import type { Finalizer } from "../Finalizer.js";

export class Exited {
  readonly _tag = "Exited";
  constructor(
    readonly nextKey: number,
    readonly exit: Exit<any, any>,
    readonly update: (_: Finalizer) => Finalizer,
  ) {}
}

export class Running {
  readonly _tag = "Running";
  constructor(
    readonly nextKey: number,
    readonly finalizers: HashMap<number, Finalizer>,
    readonly update: (_: Finalizer) => Finalizer,
  ) {}
}

export type State = Exited | Running;

/**
 * @@ type fncts.io.Scope.ReleaseMap
 */
export interface ReleaseMap extends Newtype<
  {
    readonly ReleaseMap: unique symbol;
  },
  Ref<State>
> {}

/**
 * @@ type fncts.io.Scope.ReleaseMapOps
 */
export interface ReleaseMapOps extends Newtype.Iso<ReleaseMap> {}

export const ReleaseMap: ReleaseMapOps = Newtype<ReleaseMap>();
