import { IOError } from "@fncts/base/data/exceptions";

import { identity, tuple } from "../function.js";
import { ExitTag } from "./definition.js";

/**
 * @@ fluent fncts.Exit ap
 */
export function ap<G, B, E, A>(self: Exit<G, (a: A) => B>, that: Exit<E, A>): Exit<E | G, B> {
  return self.flatMap((f) => that.map((a) => f(a)));
}

/**
 * @@ fluent fncts.Exit bimap
 */
export function bimap<E1, A, E2, B>(self: Exit<E1, A>, f: (e: E1) => E2, g: (a: A) => B): Exit<E2, B> {
  return self.isFailure() ? Exit.failCause(self.cause.map(f)) : Exit.succeed(g(self.value));
}

/**
 * @@ getter fncts.Exit causeOrNull
 */
export function causeOrNull<E, A>(self: Exit<E, A>): Cause<E> | null {
  if (self.isFailure()) {
    return self.cause;
  }

  return null;
}

/**
 * @@ static fncts.ExitOps collectAll
 */
export function collectAll<E, A>(exits: Conc<Exit<E, A>>): Maybe<Exit<E, Conc<A>>> {
  return exits.head.map((head) =>
    exits
      .drop(1)
      .foldLeft(head.map(Conc.single), (acc, el) => acc.zipWithCause(el, (c, a) => c.append(a), Cause.sequential)),
  );
}

/**
 * @@ getter fncts.Conc collectAllConcurrent
 * @@ static fncts.ExitOps collectAllConcurrent
 */
export function collectAllConcurrent<E, A>(exits: Conc<Exit<E, A>>): Maybe<Exit<E, Conc<A>>> {
  return exits.head.map((head) =>
    exits
      .drop(1)
      .foldLeft(head.map(Conc.single), (acc, el) => acc.zipWithCause(el, (c, a) => c.append(a), Cause.parallel)),
  );
}

/**
 * @@ fluent fncts.Exit flatMap
 */
export function flatMap<E, A, G, B>(ma: Exit<E, A>, f: (a: A) => Exit<G, B>): Exit<E | G, B> {
  return ma.isFailure() ? ma : f(ma.value);
}

/**
 * @@ getter fncts.Exit flatten
 */
export function flatten<E, G, A>(mma: Exit<E, Exit<G, A>>): Exit<E | G, A> {
  return mma.flatMap(identity);
}

/**
 * Returns the Exit's Success value if it exists, or throws the pretty-printed Cause if it doesn't
 *
 * @@ getter fncts.Exit getOrThrow
 */
export function getOrThrow<E, A>(self: Exit<E, A>): A {
  if (self.isFailure()) {
    throw new IOError(self.cause);
  }
  return self.value;
}

/**
 * @@ fluent fncts.Exit map
 */
export function map<E, A, B>(fa: Exit<E, A>, f: (a: A) => B): Exit<E, B> {
  return fa.isFailure() ? fa : Exit.succeed(f(fa.value));
}

/**
 * @@ fluent fncts.Exit mapError
 */
export function mapError<A, E1, E2>(self: Exit<E1, A>, f: (e: E1) => E2): Exit<E2, A> {
  return self.isFailure() ? Exit.failCause(self.cause.map(f)) : self;
}

/**
 * @@ fluent fncts.Exit mapErrorCause
 */
export function mapErrorCause<A, E1, E2>(self: Exit<E1, A>, f: (e: Cause<E1>) => Cause<E2>): Exit<E2, A> {
  return self.isFailure() ? Exit.failCause(f(self.cause)) : self;
}

/**
 * @@ fluent fncts.Exit match
 */
export function match<E, A, B, C>(exit: Exit<E, A>, onFailure: (e: Cause<E>) => B, onSuccess: (a: A) => C): B | C {
  switch (exit._tag) {
    case ExitTag.Success: {
      return onSuccess(exit.value);
    }
    case ExitTag.Failure: {
      return onFailure(exit.cause);
    }
  }
}

/**
 * Returns the Exit's Success value if it exists
 *
 * @@ getter fncts.Exit value
 */
export function value<E, A>(self: Exit<E, A>): A | undefined {
  if (self.isFailure()) {
    return undefined;
  }
  return self.value;
}

/**
 * @@ fluent fncts.Exit zip
 */
export function zip<EA, A, EB, B>(self: Exit<EA, A>, that: Exit<EB, B>): Exit<EA | EB, readonly [A, B]> {
  return self.zipWith(that, tuple);
}

/**
 * @@ fluent fncts.Exit zipConcurrent
 */
export function zipConcurrent<EA, A, EB, B>(self: Exit<EA, A>, that: Exit<EB, B>): Exit<EA | EB, readonly [A, B]> {
  return self.zipWithConcurrent(that, tuple);
}

/**
 * @@ fluent fncts.Exit zipLeft
 */
export function zipLeft<E, A, G, B>(self: Exit<E, A>, that: Exit<G, B>): Exit<E | G, A> {
  return self.zipWithCause(that, (a, _) => a, Cause.sequential);
}

/**
 * @@ fluent fncts.Exit zipLeftConcurrent
 */
export function zipLeftConcurrent<E, A, G, B>(self: Exit<E, A>, that: Exit<G, B>): Exit<E | G, A> {
  return self.zipWithCause(that, (a, _) => a, Cause.parallel);
}

/**
 * @@ fluent fncts.Exit zipRight
 */
export function zipRight<E, A, G, B>(self: Exit<E, A>, that: Exit<G, B>): Exit<E | G, B> {
  return self.zipWithCause(that, (_, b) => b, Cause.sequential);
}

/**
 * @@ fluent fncts.Exit zipRightConcurrent
 */
export function zipRightConcurrent<E, A, G, B>(self: Exit<E, A>, that: Exit<G, B>): Exit<E | G, B> {
  return self.zipWithCause(that, (_, b) => b, Cause.parallel);
}

/**
 * @@ fluent fncts.Exit zipWith
 */
export function zipWith<EA, A, EB, B, C>(fa: Exit<EA, A>, fb: Exit<EB, B>, f: (a: A, b: B) => C): Exit<EA | EB, C> {
  return fa.zipWithCause(fb, f, Cause.sequential);
}

/**
 * @@ fluent fncts.Exit zipWithCause
 */
export function zipWithCause<E, A, G, B, C>(
  fa: Exit<E, A>,
  fb: Exit<G, B>,
  f: (a: A, b: B) => C,
  g: (ea: Cause<E>, eb: Cause<G>) => Cause<E | G>,
): Exit<E | G, C> {
  switch (fa._tag) {
    case ExitTag.Failure: {
      switch (fb._tag) {
        case ExitTag.Success: {
          return fa;
        }
        case ExitTag.Failure: {
          return Exit.failCause(g(fa.cause, fb.cause));
        }
      }
    }
    case ExitTag.Success: {
      switch (fb._tag) {
        case ExitTag.Success: {
          return Exit.succeed(f(fa.value, fb.value));
        }
        case ExitTag.Failure: {
          return fb;
        }
      }
    }
  }
}

/**
 * @@ fluent fncts.Exit zipWithConcurrent
 */
export function zipWithConcurrent<EA, A, EB, B, C>(
  fa: Exit<EA, A>,
  fb: Exit<EB, B>,
  f: (a: A, b: B) => C,
): Exit<EA | EB, C> {
  return fa.zipWithCause(fb, f, Cause.parallel);
}
