import { Both, Left, Right } from "./definition.js";

/**
 * @@ static fncts.TheseOps left
 * @@ static fncts.These.Left __call
 */
export function left<E = never, A = never>(e: E): These<E, A> {
  return new Left(e);
}

/**
 * @@ static fncts.TheseOps right
 * @@ static fncts.These.Right __call
 */
export function right<E = never, A = never>(a: A): These<E, A> {
  return new Right(a);
}

/**
 * @@ static fncts.TheseOps both
 * @@ static fncts.These.Both __call
 */
export function both<E = never, A = never>(e: E, a: A): These<E, A> {
  return new Both(e, a);
}

/**
 * @@ static fncts.TheseOps rightOrBoth
 */
export function rightOrBoth<E = never, A = never>(e: Maybe<E>, a: A): These<E, A> {
  return e.match(
    () => These.right(a),
    (e) => These.both(e, a),
  );
}
