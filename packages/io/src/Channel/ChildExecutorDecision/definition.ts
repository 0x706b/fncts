export interface Continue {
  readonly _tag: "Continue";
}

export interface Close {
  readonly _tag: "Close";
  readonly value: any;
}

export interface Yield {
  readonly _tag: "Yield";
}

/**
 * @@ type fncts.io.Channel.ChildExecutorDecision
 * @@ companion fncts.io.Channel.ChildExecutorDecisionOps
 */
export type ChildExecutorDecision = Continue | Close | Yield;

/**
 * @@ static fncts.io.Channel.ChildExecutorDecisionOps Continue
 */
export const Continue: ChildExecutorDecision = {
  _tag: "Continue",
};

/**
 * @@ static fncts.io.Channel.ChildExecutorDecisionOps Close
 */
export function Close(value: any): ChildExecutorDecision {
  return {
    _tag: "Close",
    value,
  };
}

/**
 * @@ static fncts.io.Channel.ChildExecutorDecisionOps Yield
 */
export const Yield: ChildExecutorDecision = {
  _tag: "Yield",
};
