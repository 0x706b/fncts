import type { DiffResult } from "./DiffResult/definition.js";
import type { Environment } from "@fncts/base/data/Environment/definition";

import { environmentWithPure, modify } from "@fncts/base/control/Pure/core";
import { Tag } from "@fncts/base/data/Tag/definition";

export const DEFAULT_MAX_DIFF_BUDGET = 250_000;
export const DEFAULT_MAX_DIFF_DEPTH  = 100;
export const DEFAULT_MAX_LCS_MATRIX  = 250_000;

export interface DiffOptions {
  readonly maxBudget: number;
  readonly maxDepth: number;
  readonly maxLcsMatrix: number;
}

export type DiffConfig = DiffOptions;

export const DiffConfigTag: Tag<DiffConfig> = new Tag<DiffConfig>("fncts.Diff.DiffConfig");

export type DiffStackEntry = readonly [expected: unknown, actual: unknown, comparator: object];

export interface DiffState {
  readonly remainingBudget: number;
  readonly stack: ReadonlyArray<DiffStackEntry>;
}

export type PDiffComputation<A> = Pure<never, DiffState, DiffState, DiffConfig, never, A>;
export type DiffComputation = PDiffComputation<DiffResult>;

export function initialDiffState(config: DiffConfig): DiffState {
  return { remainingBudget: config.maxBudget, stack: [] };
}

// Avoid Environment/api here: its HashMap dependency implements Diffable.
export function readDiffConfig(env: Environment<DiffConfig>): DiffConfig {
  const entries = env.map[Symbol.iterator]();
  for (let entry = entries.next(); !entry.done; entry = entries.next()) {
    const [curTag, value] = entry.value;
    if (curTag === DiffConfigTag || curTag.id === DiffConfigTag.id) {
      return value as DiffConfig;
    }
  }
  throw new Error("DiffConfig not found in Environment");
}

export function withConfig<A>(f: (config: DiffConfig) => PDiffComputation<A>): PDiffComputation<A> {
  return environmentWithPure((env: Environment<DiffConfig>) => f(readDiffConfig(env)));
}

export function consumeBudget(cost = 1): PDiffComputation<boolean> {
  return modify((state: DiffState) => {
    const remainingBudget = state.remainingBudget - cost;
    return [remainingBudget >= 0, { ...state, remainingBudget }];
  });
}
