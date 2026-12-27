import type { Diff } from "./definition.js";
import type { DiffResult } from "./DiffResult/definition.js";
import type { DiffConfig, DiffOptions, PDiffComputation } from "./env.js";

import { Environment } from "@fncts/base/data/Environment/definition";

import {
  DEFAULT_MAX_DIFF_BUDGET,
  DEFAULT_MAX_DIFF_DEPTH,
  DEFAULT_MAX_LCS_MATRIX,
  DiffConfigTag,
  initialDiffState,
} from "./env.js";

export function resolveDiffConfig(options?: Partial<DiffOptions>): DiffConfig {
  return {
    maxBudget: options?.maxBudget ?? DEFAULT_MAX_DIFF_BUDGET,
    maxDepth: options?.maxDepth ?? DEFAULT_MAX_DIFF_DEPTH,
    maxLcsMatrix: options?.maxLcsMatrix ?? DEFAULT_MAX_LCS_MATRIX,
  };
}

/** @@ fluent fncts.Diff run */
export function run<A>(self: Diff<A>, expected: A, actual: A, options?: Partial<DiffOptions>): DiffResult {
  return runDiffComputation(self.diff(expected, actual), options);
}

export function runDiffComputation<A>(computation: PDiffComputation<A>, options?: Partial<DiffOptions>): A {
  const config = resolveDiffConfig(options);
  const env    = Environment.empty.add(config, DiffConfigTag);
  return computation.provideEnvironment(env).unsafeRunStateResult(initialDiffState(config));
}
