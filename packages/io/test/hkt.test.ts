import type { ApplicativeExcept, MonadExcept } from "@fncts/base/typeclass";

import "@fncts/io/IO/instances";
import "@fncts/io/STM/instances";
import "@fncts/io/Stream/instances";

import { catchJust, either } from "@fncts/base/typeclass/ApplicativeExcept";
import { absolve } from "@fncts/base/typeclass/MonadExcept";
import { deepEqualTo } from "@fncts/test/control/Assertion";
import { test } from "@fncts/test/vitest";

function recoverWith<F extends Kind<Out<_>, Out<_>>, E, A, E1, B>(
  fa: F<E, A>,
  f: (e: E) => F<E1, B>,
  /** @@ auto */ F: ApplicativeExcept<F>,
): F<E1, A | B> {
  return F.catchAll(fa, f);
}

function absolveF<F extends Kind<Out<_>, Out<_>>, E, E1, A>(
  fa: F<E, Either<E1, A>>,
  /** @@ auto */ F: MonadExcept<F>,
): F<E | E1, A> {
  return absolve(fa);
}

suite("IO / STM / Stream Forall instances", () => {
  test.io(
    "IO.MonadExcept resolves via @@ auto and unifies R and E",
    Do((Δ) => {
      const failIO: IO<never, string, never> = IO.failNow("boom");
      const recovered = Δ(recoverWith(failIO, (e: string) => IO.succeedNow(e.length)));
      const asEither  = Δ(either(failIO));
      const absolved  = Δ(absolveF(IO.succeedNow(Either.right<string, number>(42))));
      const targetIO: IO<never, "target" | "other", number> = IO.failNow("target");
      const caught = Δ(
        catchJust(targetIO, (e) => (e === "target" ? Just(IO.succeedNow(99)) : Nothing())),
      );
      return (
        recovered.assert(strictEqualTo(4)) &&
        asEither.assert(strictEqualTo(Either.left("boom"))) &&
        absolved.assert(strictEqualTo(42)) &&
        caught.assert(strictEqualTo(99))
      );
    }),
  );

  test.io(
    "catchJust defers provisional IO<R, _, _> merging",
    Do((Δ) => {
      const tagA = Tag<{ a: number }>();
      const tagB = Tag<{ b: number }>();
      const ioA: IO<{ a: number }, "err" | "keep", number> = IO.failNow("err");
      const ioB: IO<{ b: number }, never, number>          = IO.environmentWith((env: Environment<{ b: number }>) =>
        env.get(tagB).b,
      );
      const merged = catchJust(ioA, (e) => (e === "err" ? Just(ioB) : Nothing()));
      const result = Δ(merged.provideEnvironment(Environment().add({ a: 1 }, tagA).add({ b: 7 }, tagB)));
      return result.assert(strictEqualTo(7));
    }),
  );

  test.io(
    "STM.MonadExcept resolves via @@ auto",
    Do((Δ) => {
      const recovered = Δ(STM.atomically(recoverWith(STM.failNow("boom"), (e: string) => STM.succeedNow(e.length))));
      const absolved  = Δ(STM.atomically(absolveF(STM.succeedNow(Either.right<string, number>(12)))));
      return recovered.assert(strictEqualTo(4)) && absolved.assert(strictEqualTo(12));
    }),
  );

  test.io(
    "Stream.MonadExcept resolves via @@ auto",
    Do((Δ) => {
      const recovered = Δ(
        recoverWith(Stream.failNow("boom"), (e: string) => Stream.succeedNow(e.length)).runCollect,
      );
      return recovered.assert(deepEqualTo(Conc(4)));
    }),
  );
});
