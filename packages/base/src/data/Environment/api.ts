import { ServiceNotFoundError } from "@fncts/base/data/Environment/ServiceNotFoundError";

/**
 * @@ fluent fncts.Environment add
 */
export function add<R, H extends S, S = H>(
  self: Environment<R>,
  service: H,
  /** @@ auto */ tag: Tag<S>,
): Environment<R | S>;
export function add<R, H extends S, S = H, I = S>(
  self: Environment<R>,
  service: H,
  /** @@ auto */ tag: Tag<S, I>,
): Environment<R | I>;
export function add<R, H extends S, S = H>(self: Environment<R>, service: H, tag: Tag<S>): Environment<R | S> {
  return new Environment(self.map.set(tag, service));
}

/**
 * @@ static fncts.EnvironmentOps empty
 */
export const empty = Environment();

type Tags<R> = R extends infer S ? Tag<any, S> : never;

/**
 * @@ fluent fncts.Environment get
 */
export function get<R, T extends Tags<R>>(self: Environment<R>, tag: T): Tag.Service<T> {
  return unsafeCoerce(self.unsafeGet(tag));
}

/**
 * @@ fluent fncts.Environment getMaybe
 */
export function getMaybe<R, S, I>(self: Environment<R>, tag: Tag<S, I>): Maybe<S> {
  return unsafeCoerce(self.cache.get(tag));
}

/**
 * @@ static fncts.EnvironmentOps __call
 */
export function make(): Environment<never> {
  return new Environment(HashMap.empty(), HashMap.empty());
}

/**
 * @@ operator fncts.Environment +
 * @@ fluent fncts.Environment union
 */
export function union<R, R1>(self: Environment<R>, that: Environment<R1>): Environment<R & R1> {
  return new Environment(self.map.union(that.map));
}

/**
 * @@ fluent fncts.Environment unsafeGet
 */
export function unsafeGet<R, S, I>(self: Environment<R>, tag: Tag<S, I>): S {
  return self.cache.get(tag).match(
    () => {
      const iterator = self.map[Symbol.iterator]();
      let service: S = null!;
      let r: IteratorResult<readonly [Tag<unknown>, unknown]>;
      while (!(r = iterator.next()).done) {
        const [curTag, curService] = r.value;
        if (curTag == tag) {
          service = curService as S;
        }
      }
      if (service === null) throw new ServiceNotFoundError(tag);
      else {
        self.cache = self.cache.set(tag, service);
        return service;
      }
    },
    (a) => a as S,
  );
}

/**
 * @@ fluent fncts.Environment update
 */
export function update<R, S extends R>(self: Environment<R>, f: (s: S) => S, tag: Tag<S>): Environment<R> {
  return self.add(f(self.unsafeGet(tag)), tag);
}
