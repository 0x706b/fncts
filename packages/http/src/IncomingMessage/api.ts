import type { IncomingMessage } from "./definition.js";

/**
 * @@ fluent fncts.http.IncomingMessage schemaBodyJson
 */
export function schemaBodyJson<E, A>(self: IncomingMessage<E>, schema: Schema<A>): IO<never, E | ParseError, A> {
  const decode = schema.decode;
  return self.json.flatMap(decode);
}

/**
 * @@ fluent fncts.http.IncomingMessage schemaBodyUrlParams
 */
export function schemaBodyUrlParams<E, A>(self: IncomingMessage<E>, schema: Schema<A>): IO<never, E | ParseError, A> {
  const decode = schema.decode;
  return self.urlParamsBody.flatMap(decode);
}

/**
 * @@ fluent fncts.http.IncomingMessage schemaHeaders
 */
export function schemaHeaders<E, A>(self: IncomingMessage<E>, schema: Schema<A>): IO<never, E | ParseError, A> {
  const decode = schema.decode;
  return decode(self.headers);
}
