import {
  isMatching as rootIsMatching,
  Match as RootMatch,
  match as rootMatch,
  P as RootP,
  Pattern as RootPattern,
} from "@fncts/pattern";
import { NonExhaustiveMatchError } from "@fncts/pattern/errors";
import { exhaustive, Match, match, matchType, withPattern } from "@fncts/pattern/Match";
import { P, Pattern } from "@fncts/pattern/Pattern";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type Shape = { readonly kind: "circle"; readonly r: number } | { readonly kind: "square"; readonly s: number };

suite("match builders and terminal execution", () => {
  suite("value mode and function mode", () => {
    test("fluent and standalone parity in value mode", () => {
      const input  = { kind: "circle", r: 5 } as Shape;
      const fluent = input.match
        .with({ kind: "circle" }, (c) => `circle:${c.r}`)
        .with({ kind: "square" }, (sq) => sq.s)
        .exhaustive();
      const standalone = exhaustive(
        withPattern(
          withPattern(match(input), { kind: "circle" }, (c) => `circle:${c.r}`),
          { kind: "square" },
          (sq) => sq.s,
        ),
      );
      type _Out = Assert<Equal<typeof fluent, string | number>>;
      return (fluent === "circle:5").assert(isTrue) && (standalone === "circle:5").assert(isTrue);
    });

    test("Match.type<Input>() creates reusable matcher function", () => {
      const area = Match.type<Shape>()
        .with({ kind: "circle" }, (c) => c.r * c.r)
        .with({ kind: "square" }, (sq) => sq.s * sq.s)
        .exhaustive();
      const viaStandalone = matchType<Shape>()
        .with({ kind: "circle" }, (c) => c.r * 2)
        .otherwise(() => -1);
      return (
        area({ kind: "circle", r: 3 }).assert(strictEqualTo(9)) &&
        area({ kind: "square", s: 4 }).assert(strictEqualTo(16)) &&
        viaStandalone({ kind: "circle", r: 3 }).assert(strictEqualTo(6)) &&
        viaStandalone({ kind: "square", s: 4 }).assert(strictEqualTo(-1))
      );
    });

    test("supports when() refinement and plain predicate without shrinking coverage", () => {
      const fn = Match.type<string | number>()
        .when(
          (v): v is string => typeof v === "string",
          (s) => {
            type _S = Assert<Equal<typeof s, string>>;
            return s.length;
          },
        )
        .when(
          (v) => (v as number) > 10,
          () => -1,
        )
        .otherwise((rest) => {
          type _R = Assert<Equal<typeof rest, string | number>>;
          return 0;
        });
      return fn("hello").assert(strictEqualTo(5)) && fn(20).assert(strictEqualTo(-1)) && fn(5).assert(strictEqualTo(0));
    });
  });

  suite("deferred, immutable, and isolated execution", () => {
    test("does not run predicates or handlers during construction or forking", () => {
      let predCalls    = 0;
      let handlerCalls = 0;
      const base       = Match.type<number>().when(
        (n) => {
          predCalls += 1;
          return n > 0;
        },
        (n) => {
          handlerCalls += 1;
          return n;
        },
      );
      const forkA          = base.with(0, () => 0);
      const forkB          = base.otherwise(() => -1);
      const callsBeforeRun = predCalls + handlerCalls;
      const resA           = forkA.otherwise(() => -2)(0);
      const resB           = forkB(0);
      return callsBeforeRun.assert(strictEqualTo(0)) && resA.assert(strictEqualTo(0)) && resB.assert(strictEqualTo(-1));
    });

    test("evaluates branches in order, stops at first match, and re-evaluates on every call", () => {
      let counter     = 0;
      let secondCalls = 0;
      const builder   = (1).match
        .with(1, () => {
          counter += 1;
          return counter;
        })
        .with(P._, () => {
          secondCalls += 1;
          return -1;
        });
      const r1 = builder.run();
      const r2 = builder.run();
      return r1.assert(strictEqualTo(1)) && r2.assert(strictEqualTo(2)) && secondCalls.assert(strictEqualTo(0));
    });

    test("reentrant recursive matching keeps capture state isolated", () => {
      type Tree = { readonly value: number; readonly child?: Tree };
      const sum = Match.type<Tree>()
        .with({ value: P.select("v"), child: P.optional(P.select("c")) }, ({ v, c }): number => {
          return c ? v + sum(c) : v;
        })
        .otherwise(() => 0);
      const tree: Tree = { value: 1, child: { value: 2, child: { value: 3 } } };
      return sum(tree).assert(strictEqualTo(6));
    });

    test("preserves original input identity", () => {
      const obj = { a: 1 };
      const out = obj.match.with({ a: 1 }, (x) => x).otherwise((x) => x);
      return (out === obj).assert(isTrue);
    });

    test("propagates thrown errors without trying subsequent branches or fallback", () => {
      const boom         = new Error("handler boom");
      let fallbackCalled = false;
      let caught: unknown;
      try {
        (1).match
          .with(1, () => {
            throw boom;
          })
          .with(P._, () => {
            fallbackCalled = true;
            return 2;
          })
          .otherwise(() => {
            fallbackCalled = true;
            return 3;
          });
      } catch (err) {
        caught = err;
      }
      return (caught === boom).assert(isTrue) && fallbackCalled.assert(isFalse);
    });

    test("returns rejected or resolved Promise from async handler as an ordinary value", () => {
      const p   = Promise.resolve(42);
      const out = (1).match.with(1, () => p).otherwise(() => Promise.resolve(0));
      return (out === p).assert(isTrue);
    });

    test("unmatched run and exhaustive throw NonExhaustiveMatchError without serializing input", () => {
      const secret = { token: "SECRET_SHOULD_NOT_APPEAR" };
      let err1: unknown;
      let err2: unknown;
      try {
        secret.match.with({ token: "other" }, () => 1).run();
      } catch (e) {
        err1 = e;
      }
      try {
        const fn = (exhaustive as any)(Match.type<number>().with(1, () => 1)) as (n: number) => number;
        fn(2);
      } catch (e) {
        err2 = e;
      }
      return (
        (err1 instanceof NonExhaustiveMatchError).assert(isTrue) &&
        (!(err1 as Error).message.includes("SECRET_SHOULD_NOT_APPEAR")).assert(isTrue) &&
        (err2 instanceof NonExhaustiveMatchError).assert(isTrue)
      );
    });
  });

  suite("root, subpath, global getter, and member precedence", () => {
    test("root exports match subpath exports and P equals Pattern", () =>
      (rootMatch === match).assert(isTrue) &&
      (RootMatch === Match).assert(isTrue) &&
      (RootP === P).assert(isTrue) &&
      (RootPattern === P).assert(isTrue) &&
      (P === Pattern).assert(isTrue) &&
      rootIsMatching({ a: 1 }, { a: 1 }).assert(isTrue));

    test("global value.match getter works where no existing member or ADT destructor wins", () => {
      const value = { kind: "ok", n: 42 } as { kind: "ok"; n: number } | { kind: "err" };
      const res   = value.match
        .with({ kind: "ok" }, (v) => v.n)
        .with({ kind: "err" }, () => 0)
        .exhaustive();
      return res.assert(strictEqualTo(42));
    });

    test("Maybe, Either, String.match, and user-defined match retain precedence while match(value) always builds", () => {
      const maybeVal      = Maybe.just(7);
      const maybeDestruct = maybeVal.match(
        () => 0,
        (n) => n + 1,
      );
      const maybeViaFn = match(maybeVal)
        .with(P._, () => "maybe-builder")
        .exhaustive();

      const eitherVal      = Either.right(10);
      const eitherDestruct = eitherVal.match(
        () => -1,
        (n) => n * 2,
      );
      const eitherViaFn = match(eitherVal)
        .with(P._, () => "either-builder")
        .exhaustive();

      const str      = "hello";
      const strRegex = str.match(/ell/)?.[0];
      const strViaFn = match(str)
        .with("hello", () => "str-builder")
        .otherwise(() => "no");

      const userObj    = { match: () => "custom-member" };
      const userMember = userObj.match();
      const userViaFn  = match(userObj)
        .with(P._, () => "user-builder")
        .exhaustive();

      // Never-invoked negative fixtures proving native/user members are NOT builder getters
      function _negativeMemberPrecedence() {
        // @ts-expect-error String.match is the native regex method, not a builder getter
        str.match.with("hello", () => 1);
        // @ts-expect-error userObj.match is the user's method, not a builder getter
        userObj.match.with(P._, () => 1);
      }

      return (
        maybeDestruct.assert(strictEqualTo(8)) &&
        maybeViaFn.assert(strictEqualTo("maybe-builder")) &&
        eitherDestruct.assert(strictEqualTo(20)) &&
        eitherViaFn.assert(strictEqualTo("either-builder")) &&
        (strRegex === "ell").assert(isTrue) &&
        strViaFn.assert(strictEqualTo("str-builder")) &&
        userMember.assert(strictEqualTo("custom-member")) &&
        userViaFn.assert(strictEqualTo("user-builder"))
      );
    });
  });
});
