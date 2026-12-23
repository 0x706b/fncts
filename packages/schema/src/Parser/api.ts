import type { ParseOptions } from "../AST.js";

import { parserFor } from "./interpreter.js";

/**
 * @@ getter fncts.schema.Schema decode
 * @@ getter fncts.schema.Parser decode
 */
export function decode<A>(schema: Schema<A>): Parser<A> {
  return parserFor(schema.ast, true);
}

/**
 * @@ getter fncts.schema.Schema decodeMaybe
 * @@ getter fncts.schema.Parser decodeMaybe
 */
export function decodeMaybe<A>(schema: Schema<A>): <A>(input: A, options?: ParseOptions) => Maybe<A> {
  return parseMaybe(schema.ast.getTo);
}

/**
 * @@ getter fncts.schema.Schema encode
 * @@ getter fncts.schema.Parser encode
 */
export function encode<A>(schema: Schema<A>): <A>(input: A, options?: ParseOptions) => ParseResult<unknown> {
  return parserFor(schema.ast, false);
}

/**
 * @@ getter fncts.schema.Schema encodeMaybe
 * @@ getter fncts.schema.Parser encodeMaybe
 */
export function encodeMaybe<A>(schema: Schema<A>): <A>(input: A, options?: ParseOptions) => Maybe<unknown> {
  return (input, options) => encode(schema)(input, options).toMaybe;
}

function parseMaybe(ast: AST) {
  const parse = parserFor(ast, true);
  return (input: unknown, options?: ParseOptions): Maybe<any> => {
    return parse(input, options).toMaybe;
  };
}

function parseOrThrow(ast: AST) {
  const parser = parserFor(ast, true);
  return (input: unknown, options?: ParseOptions) => {
    return parser(input, options).match((failure) => {
      throw new Error(ParseError.drawTree(failure));
    }, Function.identity);
  };
}

/**
 * @@ getter fncts.schema.Schema asserts
 * @@ getter fncts.schema.Parser asserts
 */
export function asserts<A>(schema: Schema<A>) {
  return (input: unknown, options?: ParseOptions): asserts input is A => {
    parseOrThrow(schema.ast.getTo)(input, options);
  };
}
