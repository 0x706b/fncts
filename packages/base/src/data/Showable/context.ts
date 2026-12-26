import type { Formatter } from "@fncts/base/data/Showable/formatter";
import type { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import type { ShowStyle, StyleFunction } from "@fncts/base/data/Showable/styles";

import { defaultFormatters } from "@fncts/base/data/Showable/formatters";
import { defaultShowStyle, stylizeNoColor } from "@fncts/base/data/Showable/styles";

/**
 * User-configurable options controlling how values are formatted and rendered.
 * Pass a partial object to `show` or `createShow`; unspecified properties fall back to their defaults.
 */
export interface ShowOptions {
  /**
   * Maximum number of elements formatted for arrays, typed arrays, `Conc`, `Set`, `Map`,
   * `ArrayBuffer` bytes, and `formatSequence` before truncating with a `... N more item(s)`
   * (or `byte(s)`) trailer.
   *
   * @default 100
   */
  readonly maxArrayLength: number;
  /**
   * Maximum number of characters included in a formatted string before truncating and
   * appending `... N more character(s)`.
   *
   * @default 100
   */
  readonly maxStringLength: number;
  /**
   * Target line width in terminal columns (ignoring ANSI escape codes) at which single-line
   * blocks break onto multiple lines, multiline strings split, and grouped columns wrap.
   *
   * @default 100
   */
  readonly breakLength: number;
  /**
   * Controls single-line block collapsing, multiline string splitting, and column grouping.
   * `false` or `0` disables single-line collapsing and column grouping; `true` or a positive
   * number enables them, with higher values allowing more columns per row
   * (capped at `min(Number(compact) * 4, 15)`). Setting `compact: true` also disables
   * splitting multiline strings on newlines.
   *
   * @default 3
   */
  readonly compact: number | boolean;
  /**
   * Whether to apply ANSI color styling via `styles` when no custom `stylize` function is provided.
   *
   * @default false
   */
  readonly colors: boolean;
  /**
   * Maximum nesting depth for `formatBlock` containers before collapsing deeper blocks to `[summary]`.
   *
   * @default 3
   */
  readonly depth: number;
  /**
   * Whether to include non-enumerable own properties (such as hidden object keys, non-enumerable
   * symbols, and `TypedArray` metadata properties) and affect own `Symbol.toStringTag` display.
   *
   * @default true
   */
  readonly showHidden: boolean;
  /**
   * Starting indentation in spaces used by `render` for multiline output.
   *
   * @default 0
   */
  readonly indentationLevel: number;
  /**
   * Whether to arrange multiline `groupable` blocks (`Array`, `Conc`, `TypedArray`) with more
   * than 6 body entries into aligned columns when `Number(compact) >= 1`.
   *
   * @default true
   */
  readonly groupElements: boolean;
  /**
   * Partial override of `defaultShowStyle` mapping `ShowGroup` names to styling functions.
   * Unspecified groups inherit from `defaultShowStyle`. Ignored if `stylize` is provided.
   */
  readonly styles: Partial<ShowStyle>;
  /**
   * Custom styling function `(str, group) => string` applied to `ShowDoc.styled` nodes.
   * Overrides `colors` and `styles` when provided.
   */
  readonly stylize: StyleFunction;
  /**
   * Additional custom formatters prepended before `defaultFormatters` (evaluated before
   * `Symbol.showable` and built-in formatters). Ignored when `overrideFormatters` is provided.
   */
  readonly formatters: ReadonlyArray<Formatter>;
  /**
   * Complete replacement formatter pipeline. When specified, replaces both `formatters`
   * and `defaultFormatters`.
   */
  readonly overrideFormatters: ReadonlyArray<Formatter>;
}

/**
 * Resolved, read-only configuration stored in the `Pure` environment via `ShowConfigTag`.
 */
export interface ShowConfig {
  /** Maximum number of elements formatted before truncating with a trailer. */
  readonly maxArrayLength: number;
  /** Maximum number of characters included in a formatted string before truncating. */
  readonly maxStringLength: number;
  /** Target line width in terminal columns (ignoring ANSI escape codes). */
  readonly breakLength: number;
  /** Single-line collapsing, multiline string splitting, and column-grouping level. */
  readonly compact: number | boolean;
  /** Whether ANSI colors were enabled by default (when no custom `stylize` was passed). */
  readonly colors: boolean;
  /** Maximum nesting depth for `formatBlock` containers. */
  readonly depth: number;
  /** Whether non-enumerable own properties and related metadata are included. */
  readonly showHidden: boolean;
  /** Starting indentation in spaces for multiline rendering. */
  readonly indentationLevel: number;
  /** Whether multiline `groupable` blocks may be arranged into aligned columns. */
  readonly groupElements: boolean;
  /** Fully resolved style table mapping every `ShowGroup` to a styling function. */
  readonly styles: ShowStyle;
  /** Effective styling function resolved from `stylize`, `colors`, and `styles`. */
  readonly stylize: StyleFunction;
  /** Final ordered formatter pipeline evaluated sequentially by `formatValue`. */
  readonly formatters: ReadonlyArray<Formatter>;
}

/**
 * Environment tag used to provide and read `ShowConfig` inside `ShowComputationZ`.
 */
export const ShowConfigTag: Tag<ShowConfig> = Tag<ShowConfig>("fncts.Showable.ShowConfig");

/**
 * Immutable traversal state threaded through `ShowComputationZ`.
 */
export interface ShowState {
  /** Ancestor objects and functions currently on the active recursion stack for cycle detection. */
  readonly seen: ReadonlyArray<unknown>;
  /** Map from circularly referenced values to their assigned numeric reference IDs (`*N`). */
  readonly circular: ReadonlyMap<unknown, number>;
  /** Current container nesting depth inside `formatBlock`. */
  readonly depth: number;
}

/**
 * Pure computation reading `ShowConfig` from the environment and threading immutable `ShowState`.
 */
export type PShowComputation<A> = Pure<never, ShowState, ShowState, ShowConfig, never, A>;

/**
 * A `PShowComputation` producing a declarative `ShowDoc` node.
 */
export type ShowComputation = PShowComputation<ShowDoc>;

/**
 * Initial empty traversal state passed to `unsafeRunStateResult` at the start of formatting.
 */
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

/**
 * Reads the current `ShowConfig` from the `Pure` environment.
 */
export const getConfig: PShowComputation<ShowConfig> = Pure.environmentWith((env: Environment<ShowConfig>) =>
  env.unsafeGet(ShowConfigTag),
);

/**
 * Runs a continuation with access to the resolved `ShowConfig`.
 */
export function withConfig<A>(f: (config: ShowConfig) => PShowComputation<A>): PShowComputation<A> {
  return Pure.environmentWithPure((env: Environment<ShowConfig>) => f(env.unsafeGet(ShowConfigTag)));
}

/**
 * Reads the current immutable `ShowState`.
 */
export const getState: PShowComputation<ShowState> = Pure.gets((s: ShowState) => s);
