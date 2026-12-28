/**
 * @@ fluent fncts.Identity ap
 */
export function ap<B, A>(fab: Identity<(a: A) => B>, fa: Identity<A>): Identity<B> {
  return Identity.get(Identity.reverseGet(fab)(Identity.reverseGet(fa)));
}

/**
 * @@ fluent fncts.Identity map
 */
export function map<A, B>(fa: Identity<A>, f: (a: A) => B): Identity<B> {
  return Identity.get(f(Identity.reverseGet(fa)));
}

/**
 * @@ static fncts.IdentityOps pure
 * @@ static fncts.IdentityOps __call
 */
export function pure<A>(a: A): Identity<A> {
  return Identity.get(a);
}

/**
 * @@ fluent fncts.Identity zipWith
 */
export function zipWith<A, B, C>(fa: Identity<A>, fb: Identity<B>, f: (a: A, b: B) => C): Identity<C> {
  return Identity.get(f(Identity.reverseGet(fa), Identity.reverseGet(fb)));
}

/**
 * @@ fluent fncts.Identity zip
 */
export function zip<A, B>(fa: Identity<A>, fb: Identity<B>): Identity<Zipped.Make<A, B>> {
  return fa.zipWith(fb, (a, b) => Zipped(a, b));
}

/**
 * @@ getter fncts.Identity getIdentity
 * @@ macro identity
 */
export function getIdentity<A>(self: Identity<A>): A {
  return Identity.reverseGet(self);
}
