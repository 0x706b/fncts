import type { ShowOptions } from "@fncts/base/data/Showable/context";

import { initialShowState, resolveShowConfig, ShowConfigTag } from "@fncts/base/data/Showable/context";
import { formatValue } from "@fncts/base/data/Showable/formatter";
import { render } from "@fncts/base/data/Showable/render";

export function createShow(options?: Partial<ShowOptions>): (value: unknown) => string {
  const config = resolveShowConfig(options);
  const env    = Environment.empty.add(config, ShowConfigTag);
  return (value: unknown) =>
    render(formatValue(value).provideEnvironment(env).unsafeRunStateResult(initialShowState), config);
}

export function show(value: unknown, options?: Partial<ShowOptions>): string {
  return createShow(options)(value);
}
