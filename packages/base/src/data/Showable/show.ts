import type { ShowOptions } from "@fncts/base/data/Showable/context";

import { initialShowState, resolveShowConfig, ShowConfigTag } from "@fncts/base/data/Showable/context";
import { formatValue } from "@fncts/base/data/Showable/formatter";

/**
 * Creates a reusable formatting function pre-configured with the resolved `ShowOptions`.
 */
export function createShow(options?: Partial<ShowOptions>): (value: unknown) => string {
  const config = resolveShowConfig(options);
  const env    = Environment.empty.add(config, ShowConfigTag);
  return (value: unknown) =>
    formatValue(value).provideEnvironment(env).unsafeRunStateResult(initialShowState).render(config);
}

/**
 * Formats a value into a human-readable string using optional `ShowOptions`.
 */
export function show(value: unknown, options?: Partial<ShowOptions>): string {
  return createShow(options)(value);
}
