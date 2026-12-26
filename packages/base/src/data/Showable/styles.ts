import * as Ansi from "@fncts/base/util/AnsiFormat";

/**
 * Semantic styling categories used by `ShowDoc.styled` nodes.
 */
export type ShowGroup =
  | "string"
  | "number"
  | "boolean"
  | "bigint"
  | "special"
  | "undefined"
  | "null"
  | "symbol"
  | "date"
  | "regexp"
  | "module"
  | "dim";

/**
 * Mapping from every `ShowGroup` to a function that styles a text fragment.
 */
export type ShowStyle = Record<ShowGroup, (s: string) => string>;

/**
 * Default ANSI color and text-attribute styling table used when `colors: true`.
 */
export const defaultShowStyle: ShowStyle = {
  string: Ansi.green,
  number: Ansi.yellow,
  boolean: Ansi.yellow,
  bigint: Ansi.yellow,
  special: Ansi.cyan,
  undefined: Ansi.brightBlack,
  null: Ansi.bold,
  symbol: Ansi.green,
  date: Ansi.magenta,
  regexp: Ansi.red,
  module: Ansi.underline,
  dim: Ansi.dim,
};

/**
 * Function that formats a text fragment according to its semantic `ShowGroup`.
 */
export type StyleFunction = (str: string, group: ShowGroup) => string;

/**
 * Default ANSI `StyleFunction` applying `defaultShowStyle[group]`.
 */
export function stylizeWithColor(str: string, group: ShowGroup): string {
  return defaultShowStyle[group](str);
}

/**
 * No-op `StyleFunction` returning the input string unchanged.
 */
export function stylizeNoColor(str: string, _: ShowGroup): string {
  return str;
}
