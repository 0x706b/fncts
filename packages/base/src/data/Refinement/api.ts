/**
 * @@ fluent fncts.Refinement and
 * @@ operator fncts.Refinement &&
 */
export function and<A, B extends A, C extends B>(self: Refinement<A, B>, that: Refinement<B, C>): Refinement<A, C>;
export function and<A, B extends A>(self: Refinement<A, B>, that: Predicate<B>): Refinement<A, B>;
export function and<A, B extends A>(self: Refinement<A, B>, that: Predicate<B>): Refinement<A, B> {
  return (a): a is B => self(a) && that(a);
}

/**
 * @@ fluent fncts.Refinement contramap
 */
export function contramap<B extends A, A extends C, C>(self: Refinement<A, B>, f: (c: C) => A): Refinement<C, B> {
  return (c): c is B => self(f(c));
}

/**
 * @@ fluent fncts.Refinement or
 * @@ operator fncts.Refinement ||
 */
export function or<B extends A, A, C extends A>(self: Refinement<A, B>, that: Refinement<A, C>): Refinement<A, B | C> {
  return (a): a is B | C => self(a) || that(a);
}

/**
 * @@ fluent fncts.Refinement invert
 */
export function invert<A, B extends A>(self: Refinement<A, B>): Refinement<A, Exclude<A, B>> {
  return (a): a is Exclude<A, B> => !self(a);
}
