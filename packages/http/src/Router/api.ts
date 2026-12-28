import type { HttpApp } from "../HttpApp.js";
import type { Method } from "../Method.js";
import type { PathInput, Route } from "../Route.js";

import { RouteImpl } from "../Route/internal.js";
import { ServerRequest } from "../ServerRequest.js";
import { ServerResponse } from "../ServerResponse.js";
import { Router } from "./definition.js";
import { RouterInternal } from "./internal.js";

/**
 * @@ static fncts.http.RouterOps empty
 */
export const empty: Router<never, never> = new RouterInternal(Conc.empty(), Conc.empty());

export function route(method: Method | "*") {
  return <R1, E1>(path: PathInput, handler: Route.Handler<R1, E1>) =>
    <R, E>(self: Router<R, E>): Router<R | Router.ExcludeProvided<R1>, E | E1> =>
      new RouterInternal<any, any>(self.routes.append(new RouteImpl(method, path, handler)), self.mounts);
}

/**
 * @@ fluent fncts.http.Router get
 */
export function get<R, E, R1, E1>(
  self: Router<R, E>,
  path: PathInput,
  handler: Route.Handler<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(new RouteImpl("GET", path, handler)), self.mounts);
}

/**
 * @@ static fncts.http.RouterOps get
 */
export const getStatic: <R1, E1>(
  path: PathInput,
  handler: Route.Handler<R1, E1>,
) => <R, E>(self: Router<R, E>) => Router<R | Router.ExcludeProvided<R1>, E | E1> = route("GET");

/**
 * @@ fluent fncts.http.Router post
 */
export function post<R, E, R1, E1>(
  self: Router<R, E>,
  path: PathInput,
  handler: Route.Handler<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(new RouteImpl("POST", path, handler)), self.mounts);
}

/**
 * @@ static fncts.http.RouterOps post
 */
export const postStatic: <R1, E1>(
  path: PathInput,
  handler: Route.Handler<R1, E1>,
) => <R, E>(self: Router<R, E>) => Router<R | Router.ExcludeProvided<R1>, E | E1> = route("POST");

/**
 * @@ fluent fncts.http.Router put
 */
export function put<R, E, R1, E1>(
  self: Router<R, E>,
  path: PathInput,
  handler: Route.Handler<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(new RouteImpl("PUT", path, handler)), self.mounts);
}

/**
 * @@ static fncts.http.RouterOps put
 */
export const putStatic: <R1, E1>(
  path: PathInput,
  handler: Route.Handler<R1, E1>,
) => <R, E>(self: Router<R, E>) => Router<R | Router.ExcludeProvided<R1>, E | E1> = route("PUT");

/**
 * @@ fluent fncts.http.Router patch
 */
export function patch<R, E, R1, E1>(
  self: Router<R, E>,
  path: PathInput,
  handler: Route.Handler<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(new RouteImpl("PATCH", path, handler)), self.mounts);
}

/**
 * @@ static fncts.http.RouterOps patch
 */
export const patchStatic: <R1, E1>(
  path: PathInput,
  handler: Route.Handler<R1, E1>,
) => <R, E>(self: Router<R, E>) => Router<R | Router.ExcludeProvided<R1>, E | E1> = route("PATCH");

/**
 * @@ fluent fncts.http.Router del
 */
export function del<R, E, R1, E1>(
  self: Router<R, E>,
  path: PathInput,
  handler: Route.Handler<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(new RouteImpl("DELETE", path, handler)), self.mounts);
}

/**
 * @@ static fncts.http.RouterOps del
 */
export const delStatic: <R1, E1>(
  path: PathInput,
  handler: Route.Handler<R1, E1>,
) => <R, E>(self: Router<R, E>) => Router<R | Router.ExcludeProvided<R1>, E | E1> = route("DELETE");

/**
 * @@ fluent fncts.http.Router head
 */
export function head<R, E, R1, E1>(
  self: Router<R, E>,
  path: PathInput,
  handler: Route.Handler<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(new RouteImpl("HEAD", path, handler)), self.mounts);
}

/**
 * @@ static fncts.http.RouterOps head
 */
export const headStatic: <R1, E1>(
  path: PathInput,
  handler: Route.Handler<R1, E1>,
) => <R, E>(self: Router<R, E>) => Router<R | Router.ExcludeProvided<R1>, E | E1> = route("HEAD");

/**
 * @@ fluent fncts.http.Router options
 */
export function options<R, E, R1, E1>(
  self: Router<R, E>,
  path: PathInput,
  handler: Route.Handler<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(new RouteImpl("OPTIONS", path, handler)), self.mounts);
}

/**
 * @@ static fncts.http.RouterOps options
 */
export const optionsStatic: <R1, E1>(
  path: PathInput,
  handler: Route.Handler<R1, E1>,
) => <R, E>(self: Router<R, E>) => Router<R | Router.ExcludeProvided<R1>, E | E1> = route("OPTIONS");

/**
 * @@ fluent fncts.http.Router use
 */
export function use<R, E, R1, E1>(
  self: Router<R, E>,
  f: (self: Route.Handler<R, E>) => HttpApp.Default<R1, E1>,
  __tsplusTrace?: string,
): Router<Router.ExcludeProvided<R1>, E1> {
  return new RouterInternal<any, any>(
    self.routes.map((route) => new RouteImpl(route.method, route.path, f(route.handler as any), route.prefix)),
    self.mounts.map(({ prefix, httpApp }) => ({ prefix, httpApp: f(httpApp as any) })),
  );
}

/**
 * @@ static fncts.http.RouterOps use
 */
export function useStatic<R, E, R1, E1>(
  f: (self: Route.Handler<R, E>) => HttpApp.Default<R1, E1>,
  __tsplusTrace?: string,
) {
  return (self: Router<R, E>): Router<Router.ExcludeProvided<R1>, E1> => {
    return use(self, f, __tsplusTrace);
  };
}

/**
 * @@ static fncts.http.RouterOps from
 */
export function from<R extends Route<any, any>>(
  routes: Iterable<R>,
): Router<
  R extends Route<infer Env, infer _> ? Router.ExcludeProvided<Env> : never,
  R extends Route<infer _, infer E> ? E : never
> {
  return new RouterInternal(Conc.from(routes), Conc.empty());
}

/**
 * @@ static fncts.http.RouterOps routes
 */
export function routes<Rs extends Array<Route<any, any>>>(
  ...routes: Rs
): Router<
  { [K in keyof Rs]: Rs[K] extends Route<infer Env, infer _> ? Router.ExcludeProvided<Env> : never }[number],
  { [K in keyof Rs]: Rs[K] extends Route<infer _, infer E> ? E : never }[number]
> {
  return Router.from(routes);
}

/**
 * @@ fluent fncts.http.Router append
 */
export function append<R, E, R1, E1>(
  self: Router<R, E>,
  route: Route<R1, E1>,
): Router<R | Router.ExcludeProvided<R1>, E | E1> {
  return new RouterInternal<any, any>(self.routes.append(route), self.mounts);
}

/**
 * @@ fluent fncts.http.Router concat
 */
export function concat<R, E, R1, E1>(self: Router<R, E>, that: Router<R1, E1>): Router<R | R1, E | E1> {
  return new RouterInternal(self.routes.concat(that.routes) as Conc<Route<R | R1, E | E1>>, self.mounts);
}

function removeTrailingSlash(path: PathInput): PathInput {
  return (path.endsWith("/") ? path.slice(0, -1) : path) as PathInput;
}

/**
 * @@ fluent fncts.http.Router prefixAll
 */
export function prefixAll<R, E>(self: Router<R, E>, prefix: PathInput): Router<R, E> {
  prefix = removeTrailingSlash(prefix);
  return new RouterInternal(
    self.routes.map(
      (route) =>
        new RouteImpl(
          route.method,
          route.path === "/" ? prefix : ((prefix + route.path) as PathInput),
          route.handler,
          route.prefix.map((_) => prefix + _).orElse(Just(prefix)),
        ),
    ),
    self.mounts.map(({ prefix: path, httpApp }) => ({ prefix: path === "/" ? prefix : prefix + path, httpApp })),
  );
}

/**
 * @@ fluent fncts.http.Router mount
 */
export function mount<R, E, R1, E1>(
  self: Router<R, E>,
  path: `/${string}`,
  that: Router<R1, E1>,
): Router<R | R1, E | E1> {
  return self.concat(that.prefixAll(path));
}

/**
 * @@ fluent fncts.http.Router catchAll
 */
export function catchAll<R, E, R1, E1>(
  self: Router<R, E>,
  f: (e: E) => Route.Handler<R1, E1>,
  __tsplusTrace?: string,
): Router<R | Router.ExcludeProvided<R1>, E1> {
  return self.use((handler) => handler.catchAll(f));
}

/**
 * @@ fluent fncts.http.Router catchAllCause
 */
export function catchAllCause<R, E, R1, E1>(
  self: Router<R, E>,
  f: (e: Cause<E>) => Route.Handler<R1, E1>,
  __tsplusTrace?: string,
): Router<R | Router.ExcludeProvided<R1>, E1> {
  return self.use((handler) => handler.catchAllCause(f));
}

/**
 * @@ fluent fncts.http.Router provideService
 */
export function provideService<R, E, T>(
  self: Router<R, E>,
  service: T,
  tag: Tag<T>,
  __tsplusTrace?: string,
): Router<Exclude<R, T>, E> {
  return self.use((handler) => handler.provideSomeService(service, tag));
}
