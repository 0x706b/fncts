import type { ShowConfig, ShowOptions } from "@fncts/base/data/Showable/env";
import type { ShowStyle } from "@fncts/base/data/Showable/styles";

import { defaultFormatters } from "@fncts/base/data/Showable/formatters";
import { defaultShowStyle, stylizeNoColor } from "@fncts/base/data/Showable/styles";

export * from "@fncts/base/data/Showable/env";

function mergeStyles(override?: Partial<ShowStyle>): ShowStyle {
  if (override === undefined) {
    return defaultShowStyle;
  }
  const merged = { ...defaultShowStyle };
  for (const key of Object.keys(defaultShowStyle) as Array<keyof ShowStyle>) {
    const fn = override[key];
    if (fn !== undefined) {
      merged[key] = fn;
    }
  }
  return merged;
}

/**
 * Resolves partial `ShowOptions` into a complete `ShowConfig` with all defaults,
 * merged styles, effective `stylize` function, and ordered formatter pipeline.
 */
export function resolveShowConfig(options?: Partial<ShowOptions>): ShowConfig {
  const colors     = options?.colors ?? false;
  const styles     = mergeStyles(options?.styles);
  const stylize    = options?.stylize ?? (colors ? (str, group) => styles[group](str) : stylizeNoColor);
  const formatters = options?.overrideFormatters ?? [...(options?.formatters ?? []), ...defaultFormatters];
  return {
    maxArrayLength: options?.maxArrayLength ?? 100,
    maxStringLength: options?.maxStringLength ?? 100,
    breakLength: options?.breakLength ?? 100,
    compact: options?.compact ?? 3,
    colors,
    depth: options?.depth ?? 3,
    showHidden: options?.showHidden ?? true,
    indentationLevel: options?.indentationLevel ?? 0,
    groupElements: options?.groupElements ?? true,
    styles,
    stylize,
    formatters,
  };
}
