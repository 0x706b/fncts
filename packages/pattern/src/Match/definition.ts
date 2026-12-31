import type { PreparedPattern } from "@fncts/pattern/PatternMatcher/definition";

export type MatchMode = "value" | "function";

export type MatchBranch =
  | {
      readonly _tag: "Pattern";
      readonly prepared: PreparedPattern;
      readonly handler: (...args: any[]) => unknown;
    }
  | {
      readonly _tag: "Predicate";
      readonly predicate: (value: unknown) => boolean;
      readonly handler: (value: unknown) => unknown;
    };

export const MatchTypeId = Symbol.for("@fncts/pattern/Match");
export type MatchTypeId = typeof MatchTypeId;

export declare const MatchVariance: unique symbol;
export type MatchVariance = typeof MatchVariance;

/**
 * @@ type fncts.pattern.MatchOps
 */
export interface MatchOps {}

export const Match: MatchOps = {};

/**
 * @@ type fncts.pattern.Match
 * @@ companion fncts.pattern.MatchOps
 */
export interface Match<Input, Remaining, Output, Mode extends MatchMode> {
  readonly [MatchTypeId]: MatchTypeId;
  readonly mode: Mode;
  readonly value: unknown;
  readonly branches: ReadonlyArray<MatchBranch>;
  readonly [MatchVariance]?: {
    Input: (_: never) => Input;
    Remaining: (_: never) => Remaining;
    Output: (_: never) => Output;
    Mode: (_: never) => Mode;
  };
}
