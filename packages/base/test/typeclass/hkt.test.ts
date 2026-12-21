import type { Applicative, ApplicativeExcept, FlatMap, Foldable, Monoid, Traversable } from "@fncts/base/typeclass";

import "@fncts/base/data/EitherT/api";
import "@fncts/base/collection/immutable/ReadonlyArray/instances";
import "@fncts/base/data/Maybe/instances";
import "@fncts/base/data/Either/instances";
import "@fncts/base/data/Identity/instances";
import "@fncts/base/data/Datum/instances";
import "@fncts/base/data/DatumEither/instances";
import "@fncts/base/data/Exit/instances";
import "@fncts/base/data/These/instances";
import "@fncts/base/data/Const/instances";
import "@fncts/base/control/Eval/instance";
import "@fncts/base/control/Pure/instances";
import "@fncts/base/data/number/instances";

import {
  Traversable as ReadonlyArrayTraversable,
  WitherableWithIndex as ReadonlyArrayWitherableWithIndex,
} from "@fncts/base/collection/immutable/ReadonlyArray/instances";
import { EitherT } from "@fncts/base/data/EitherT/definition";
import { PTraversal } from "@fncts/base/optics/Traversal";
import { Filterable, Functor, MonadExcept } from "@fncts/base/typeclass";

function doubleF<F extends Kind<Out<_>>>(fa: F<number>, /** @@ auto */ F: Functor<F>): F<number> {
  return fa.map((n) => n * 2);
}

function narrowNumbers<F extends Kind<Out<_>>>(fa: F<string | number>, /** @@ auto */ F: Filterable<F>) {
  const isNumber               = (a: string | number): a is number => typeof a === "number";
  const filtered: F<number>    = fa.filter(isNumber);
  const partitioned: F<number> = Filterable.partition(fa, isNumber)[1];
  return [filtered, partitioned] as const;
}

function addOneFlatMap<F extends Kind<Out<_>>>(fa: F<number>, /** @@ auto */ M: FlatMap<F>): F<number> {
  return fa.flatMap((n) => M.map(fa, () => n + 1));
}

function sumFoldable<F extends Kind<Out<_>>>(
  fa: F<number>,
  /** @@ auto */ F: Foldable<F>,
  /** @@ auto */ M: Monoid<number>,
): number {
  return fa.foldMap((n) => n);
}

function traverseAll<F extends Kind<Out<_>>, G extends Kind<Out<_>>, A, B>(
  fa: F<A>,
  f: (a: A) => G<B>,
  /** @@ auto */ F: Traversable<F>,
  /** @@ auto */ G: Applicative<G>,
): G<F<B>> {
  return fa.traverse(f);
}

function sequenceAll<F extends Kind<Out<_>>, G extends Kind<Out<_>>, A>(
  fga: F<G<A>>,
  /** @@ auto */ F: Traversable<F>,
  /** @@ auto */ G: Applicative<G>,
): G<F<A>> {
  return fga.sequence();
}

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
  return MonadExcept.absolve(fa);
}

interface UserId extends Newtype<{ readonly UserId: unique symbol }, number> {}
const UserId = Newtype<UserId>();

interface Box<A> extends Newtype<{ readonly Box: unique symbol }, A> {}
const Box = Newtype.iso1<Box>();

interface Pair<A, B> extends Newtype<{ readonly Pair: unique symbol }, readonly [A, B]> {}
const Pair = Newtype.iso2<Pair>();

suite("Native HKT & Typeclasses", () => {
  suite("concrete & partial instances", () => {
    test("Maybe Functor/Apply/Applicative/Monad/Foldable/Filterable", () => {
      const doubled = Maybe.Functor.map(Just(21), (n) => n * 2);
      const chained = Maybe.Monad.flatMap(Just(10), (n) => Just(n + 5));
      const folded  = Maybe.Foldable.foldLeft(Just(7), 3, (acc, n) => acc + n);
      return (
        doubled.assert(strictEqualTo(Just(42))) &&
        chained.assert(strictEqualTo(Just(15))) &&
        folded.assert(strictEqualTo(10))
      );
    });

    test("Either<E, _> Functor via partial application", () => {
      const right: Either<string, number> = Either.right(21);
      const left: Either<string, number>  = Either.left("boom");
      return (
        doubleF(right).assert(strictEqualTo(Either.right(42))) &&
        doubleF(left).assert(strictEqualTo(Either.left("boom")))
      );
    });

    test("Identity, Datum, Eval, Const, Pure instances", () => {
      const id       = doubleF(Identity.get(5));
      const datum    = doubleF(Datum.replete(6));
      const ev       = doubleF(Eval.now(7)).run;
      const constApp = Const.getApplicative(Number.MonoidSum);
      const c        = constApp.zipWith(Const<number, string>(10), Const<number, boolean>(20), () => "ok");
      const pureApp: Applicative<Pure<never, unknown, unknown, never, never, _>> = Pure.getApplicative<unknown>();
      const p     = pureApp.map(pureApp.pure(9), (n) => n + 1).unsafeRunResult;
      const pureM = Pure.getMonadExcept<unknown>();
      const pr    = pureM.catchAll(pureM.fail<never, never, string, number>("err"), (e) =>
        pureM.pure<never, never, never, number>(e.length),
      );
      const pOut = pr.unsafeRunResult;
      return (
        Identity.reverseGet(id).assert(strictEqualTo(10)) &&
        datum.assert(strictEqualTo(Datum.replete(12))) &&
        ev.assert(strictEqualTo(14)) &&
        c.getConst.assert(strictEqualTo(30)) &&
        p.assert(strictEqualTo(10)) &&
        pOut.assert(strictEqualTo(3))
      );
    });
  });

  test("typeclass methods infer the trailing Applicative or accept it explicitly", () => {
    const F = ReadonlyArrayWitherableWithIndex;
    const xs: ReadonlyArray<number> = [1, 2];
    const double                    = (n: number) => Just(n * 2);
    return (
      F.traverse(xs, double).assert(deepEqualTo(Just([2, 4]))) &&
      F.traverse(xs, double, Maybe.Applicative).assert(deepEqualTo(Just([2, 4]))) &&
      F.traverseWithIndex(xs, (i, n) => Just(i + n)).assert(deepEqualTo(Just([1, 3]))) &&
      F.wither(xs, (n) => Just(n === 1 ? Just(n) : Nothing())).assert(deepEqualTo(Just([1]))) &&
      F.witherWithIndex(xs, (i, n) => Just(i === 1 ? Just(n) : Nothing())).assert(deepEqualTo(Just([2]))) &&
      F.wilt(xs, (n) => Just(n === 1 ? Either.left(n) : Either.right(n))).assert(deepEqualTo(Just([[1], [2]]))) &&
      F.wiltWithIndex(xs, (i, n) => Just(i === 1 ? Either.left(n) : Either.right(n))).assert(
        deepEqualTo(Just([[2], [1]])),
      )
    );
  });

  suite("global fluent + @@ auto", () => {
    test("static and fluent helpers preserve overrides, refinements and laziness", () => {
      const xs: ReadonlyArray<number>             = [1, 2];
      const mixed: ReadonlyArray<string | number> = [1, "two", 3];
      let calls   = 0;
      const empty = Functor.as(Nothing() as Maybe<number>, ++calls, Maybe.Functor);

      return (
        Functor.map(xs, (n) => n * 2, ReadonlyArrayTraversable).assert(deepEqualTo(doubleF(xs))) &&
        narrowNumbers(mixed).assert(
          deepEqualTo([
            [1, 3],
            [1, 3],
          ]),
        ) &&
        empty.assert(strictEqualTo(Nothing())) &&
        calls.assert(strictEqualTo(0))
      );
    });

    test("polymorphic map, flatMap, foldMap, traverse, sequence", () => {
      /** @@ implicit local */
      const sum: Monoid<number> = Number.MonoidSum;
      void sum;

      const arr: ReadonlyArray<number> = [1, 2, 3];
      const traversedSome              = traverseAll(arr, (n) => (n > 0 ? Just(n * 2) : Nothing()));
      const traversedNone              = traverseAll(arr, (n) => (n > 2 ? Just(n) : Nothing()));
      const sequenced                  = sequenceAll([Just(1), Just(2)] as ReadonlyArray<Maybe<number>>);

      return (
        doubleF(arr).assert(deepEqualTo([2, 4, 6])) &&
        addOneFlatMap(Just(10)).assert(strictEqualTo(Just(11))) &&
        sumFoldable(arr).assert(strictEqualTo(6)) &&
        traversedSome.assert(deepEqualTo(Just([2, 4, 6]))) &&
        traversedNone.assert(strictEqualTo(Nothing())) &&
        sequenced.assert(deepEqualTo(Just([1, 2])))
      );
    });

    test("data-first fluent traverse/wither/wilt/traverseToConc with @@ auto and explicit override", () => {
      const autoTraverse     = ([1, 2, 3] as ReadonlyArray<number>).traverse((n) => Just(n * 2));
      const explicitTraverse = ([1, 2, 3] as ReadonlyArray<number>).traverse((n) => Just(n * 2), Maybe.Applicative);
      const autoTraverseIdx  = ([1, 2, 3] as ReadonlyArray<number>).traverseWithIndex((i, n) => Just(i + n));
      const autoWither       = ([1, 2, 3, 4] as ReadonlyArray<number>).wither((n) =>
        Eval.now(n % 2 === 0 ? Just(n) : Nothing()),
      );
      const autoWilt = ([1, 2, 3, 4] as ReadonlyArray<number>).wilt((n) =>
        Eval.now(n % 2 === 0 ? Either.right(n) : Either.left(n)),
      );
      const autoToConc = ([1, 2, 3] as ReadonlyArray<number>).toIterable.traverseToConc((n) => Just(n + 1));

      return (
        autoTraverse.assert(deepEqualTo(Just([2, 4, 6]))) &&
        explicitTraverse.assert(deepEqualTo(Just([2, 4, 6]))) &&
        autoTraverseIdx.assert(deepEqualTo(Just([1, 3, 5]))) &&
        Eval.run(autoWither).assert(deepEqualTo([2, 4])) &&
        Eval.run(autoWilt).assert(
          deepEqualTo([
            [1, 3],
            [2, 4],
          ]),
        ) &&
        autoToConc.assert(strictEqualTo(Just(Conc(2, 3, 4))))
      );
    });
  });

  suite("EitherT & PTraversal.fromTraversable", () => {
    test("EitherT over Maybe", () => {
      const r         = EitherT.right(Maybe.Applicative)<string, number>(20);
      const mapped    = EitherT.map(Maybe.Functor)((n: number) => n + 22)(r);
      const l         = EitherT.left(Maybe.Applicative)<string, number>("err");
      const recovered = EitherT.orElse(Maybe.Monad)(() => EitherT.right(Maybe.Applicative)<string, number>(99))(l);
      const ME        = EitherT.getMonadExcept(Maybe.Monad);
      const caught    = ME.catchAll(l, (e) => ME.pure(e.length));
      const absolved  = MonadExcept.absolve(ME.pure(Either.right<string, number>(7)), ME);
      return (
        mapped.assert(strictEqualTo(Just(Either.right(42)))) &&
        recovered.assert(strictEqualTo(Just(Either.right(99)))) &&
        caught.assert(strictEqualTo(Just(Either.right(3)))) &&
        absolved.assert(strictEqualTo(Just(Either.right(7))))
      );
    });

    test("Quantified Forall instances (Either, Exit, DatumEither, These, Const)", () => {
      const eLeft: Either<string, number>  = Either.left("boom");
      const eRight: Either<string, number> = Either.right(21);
      const eRec  = recoverWith(eLeft, (e) => Either.right(e.length));
      const eAbs  = absolveF(Either.right(Either.right<string, number>(5)));
      const eFlat = Either.MonadExcept.flatMap(eRight, (n) => Either.right<number, number>(n * 2));

      const xLeft: Exit<string, number> = Exit.fail("oops");
      const xRec = recoverWith(xLeft, (e) => Exit.succeed(e.length));
      const xAbs = absolveF(Exit.succeed(Either.left<number, string>(9)));

      const deLeft: DatumEither<string, number> = DatumEither.repleteLeft("bad");
      const deRec = recoverWith(deLeft, (e) => DatumEither.repleteRight(e.length));

      const th = doubleF(These.right<string, number>(10));
      const co = doubleF(Const<string, number>("keep"));

      return (
        eRec.assert(strictEqualTo(Either.right(4))) &&
        eAbs.assert(strictEqualTo(Either.right(5))) &&
        eFlat.assert(strictEqualTo(Either.right(42))) &&
        xRec.assert(strictEqualTo(Exit.succeed(4))) &&
        xAbs.assert(strictEqualTo(Exit.fail(9))) &&
        deRec.assert(strictEqualTo(DatumEither.repleteRight(3))) &&
        th.assert(deepEqualTo(These.right(20))) &&
        co.getConst.assert(strictEqualTo("keep"))
      );
    });

    test("PTraversal.fromTraversable over ReadonlyArray", () => {
      const traversal = PTraversal.fromTraversable(ReadonlyArrayTraversable)<number, number>();
      const res       = traversal.modifyA(Maybe.Applicative)((n) => Just(n * 3))([1, 2, 3]);
      return res.assert(deepEqualTo(Just([3, 6, 9])));
    });
  });

  suite("Newtype native HKT arities", () => {
    test("0-arity, 1-arity, 2-arity", () => {
      const uid  = UserId.get(42);
      const box  = Box.get("hello");
      const pair = Pair.get([1, "a"] as const);
      return (
        UserId.reverseGet(uid).assert(strictEqualTo(42)) &&
        Box.reverseGet(box).assert(strictEqualTo("hello")) &&
        Pair.reverseGet(pair).assert(deepEqualTo([1, "a"] as const))
      );
    });
  });
});
