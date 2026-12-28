import { EitherTag } from "./definition.js";

/**
 * @@ fluent fncts.Either match
 */
export function match<E, A, B, C>(self: Either<E, A>, onLeft: (e: E) => B, onRight: (a: A) => C): B | C {
  self.concrete();
  switch (self._tag) {
    case EitherTag.Left:
      return onLeft(self.left);
    case EitherTag.Right:
      return onRight(self.right);
  }
}
