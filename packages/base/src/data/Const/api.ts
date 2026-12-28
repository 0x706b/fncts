import { Const } from "./definition.js";

/**
 * @@ static fncts.ConstOps make
 * @@ static fncts.ConstOps __call
 */
export function makeConst<E, A = never>(e: E): Const<E, A> {
  return new Const(e);
}

/**
 * @@ fluent fncts.Const map
 */
export function map<E, A, B>(self: Const<E, A>, _f: (a: A) => B): Const<E, B> {
  return self.unsafeCoerce();
}
