import type { Formatter } from "@fncts/base/data/Showable/formatter";
import type { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import type { ShowStyle, StyleFunction } from "@fncts/base/data/Showable/styles";

import { defaultFormatters } from "@fncts/base/data/Showable/formatters";
import { defaultShowStyle, stylizeNoColor } from "@fncts/base/data/Showable/styles";

export interface ShowOptions {
  readonly maxArrayLength: number;
  readonly maxStringLength: number;
  readonly breakLength: number;
  readonly compact: number | boolean;
  readonly colors: boolean;
  readonly depth: number;
  readonly showHidden: boolean;
  readonly indentationLevel: number;
  readonly groupElements: boolean;
  readonly styles: Partial<ShowStyle>;
  readonly stylize: StyleFunction;
  readonly formatters: ReadonlyArray<Formatter>;
  readonly overrideFormatters: ReadonlyArray<Formatter>;
}

export interface ShowConfig {
  readonly maxArrayLength: number;
  readonly maxStringLength: number;
  readonly breakLength: number;
  readonly compact: number | boolean;
  readonly colors: boolean;
  readonly depth: number;
  readonly showHidden: boolean;
  readonly indentationLevel: number;
  readonly groupElements: boolean;
  readonly styles: ShowStyle;
  readonly stylize: StyleFunction;
  readonly formatters: ReadonlyArray<Formatter>;
}

export const ShowConfigTag: Tag<ShowConfig> = Tag<ShowConfig>("fncts.Showable.ShowConfig");

export interface ShowState {
  readonly seen: ReadonlyArray<unknown>;
  readonly circular: ReadonlyMap<unknown, number>;
  readonly depth: number;
}

export type ShowComputationZ<A> = Pure<never, ShowState, ShowState, ShowConfig, never, A>;
export type ShowComputation = ShowComputationZ<ShowDoc>;

export const initialShowState: ShowState = {
  seen: [],
  circular: new Map(),
  depth: 0,
};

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

export const getConfig: ShowComputationZ<ShowConfig> = Pure.environmentWith((env: Environment<ShowConfig>) =>
  env.unsafeGet(ShowConfigTag),
);

export function withConfig<A>(f: (config: ShowConfig) => ShowComputationZ<A>): ShowComputationZ<A> {
  return Pure.environmentWithPure((env: Environment<ShowConfig>) => f(env.unsafeGet(ShowConfigTag)));
}

export const getState: ShowComputationZ<ShowState> = Pure.gets((s: ShowState) => s);
