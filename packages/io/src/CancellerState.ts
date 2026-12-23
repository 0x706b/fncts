export const enum CancellerStateTag {
  Empty = "Empty",
  Pending = "Pending",
  Registered = "Registered",
}

export class Empty {
  readonly _tag = CancellerStateTag.Empty;
}

export class Pending {
  readonly _tag = CancellerStateTag.Pending;
}

export class Registered {
  readonly _tag = CancellerStateTag.Registered;
  constructor(readonly asyncCanceller: IO<any, any, any>) {}
}

/**
 * @@ type fncts.CancellerState
 */
export type CancellerState = Empty | Pending | Registered;

/**
 * @@ type fncts.CancellerStateOps
 */
export interface CancellerStateOps {}

export const CancellerState: CancellerStateOps = {};

/**
 * @@ static fncts.CancellerStateOps empty
 */
export const empty = new Empty();

/**
 * @@ static fncts.CancellerStateOps pending
 */
export const pending = new Pending();

/**
 * @@ static fncts.CancellerStateOps registered
 */
export function registered(asyncCanceller: IO<any, any, any>): CancellerState {
  return new Registered(asyncCanceller);
}
