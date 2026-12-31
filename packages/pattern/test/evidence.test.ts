import type { InitialRemaining, IsExhausted, SubtractRemaining } from "@fncts/pattern/internal/coverage";
import type { TypePattern } from "@fncts/pattern/Pattern";
import type { PatternMatcher, PreparedPattern } from "@fncts/pattern/PatternMatcher";

import { Guard } from "@fncts/base/data/Guard";
import { isMatching, match } from "@fncts/pattern/Match";
import { _, P, Pattern, type as pType } from "@fncts/pattern/Pattern";

import { tagKey } from "./fixtures/symbolKey.js";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type Event = { readonly kind: "a"; readonly value: number } | { readonly kind: "b"; readonly label: string };

function runGeneric<I, const P, R>(
  input: I,
  pattern: P,
  handler: (value: any) => R,
  matcher: PatternMatcher<P>,
): R | undefined {
  return match(input)
    .with(pattern, handler, matcher)
    .otherwise(() => undefined);
}

// Never-invoked negative fixtures
function _negativeEvidenceFixtures<A>(input: string | number, numInput: number | string) {
  // Optional raw pattern key is unsupported
  // @ts-expect-error missing PatternMatcher evidence for optional key
  isMatching({ a: 1 } as { a?: number }, { a: 1 });

  // Index signature pattern is unsupported
  // @ts-expect-error missing PatternMatcher evidence for index signature
  isMatching({} as Record<string, number>, {});

  // isMatching returns plain boolean with no narrowing in either branch
  const dynamicLit = "a" as "a" | "b";
  if (isMatching(dynamicLit, input)) {
    type _TrueBranch = Assert<Equal<typeof input, string | number>>;
  } else {
    type _FalseBranch = Assert<Equal<typeof input, string | number>>;
  }

  const rejectingGuard = Guard<number>((u): u is number => typeof u === "number" && u > 0);
  if (isMatching(pType<number>(rejectingGuard), numInput)) {
    type _GuardTrue = Assert<Equal<typeof numInput, number | string>>;
  } else {
    type _GuardFalse = Assert<Equal<typeof numInput, number | string>>;
  }

  // Missing guard evidence for P.type
  // @ts-expect-error an unconstrained type parameter has no Guard<A> evidence
  P.type<A>();

  // TypePattern never removes cases from coverage
  type _TypeDoesNotExhaust = Assert<
    Equal<IsExhausted<SubtractRemaining<InitialRemaining<number>, TypePattern<number>>>, false>
  >;
}

function makeTypePatternGeneric<A>(guard: Guard<A>): TypePattern<A> {
  return P.type<A>(guard);
}

suite("automatic evidence and contextual inference fixture", () => {
  test("inline literal object narrows handler without as const", () => {
    const event: Event = { kind: "a", value: 42 };
    const result       = event.match
      .with({ kind: "a", value: 42 }, (x) => {
        type _Narrowed = Assert<Equal<typeof x, { readonly kind: "a"; readonly value: 42 }>>;
        return x.value;
      })
      .otherwise(() => -1);
    return result.assert(strictEqualTo(42));
  });

  test("local implicit evidence takes precedence", () => {
    let customCalled = false;
    /** @@ implicit local */
    const customString: PatternMatcher<string> = {
      prepare: (pattern): PreparedPattern => ({
        captures: { mode: "none" },
        test: (value, present) => {
          customCalled = true;
          return present && typeof value === "string" && value.toLowerCase() === pattern.toLowerCase()
            ? { matched: true, selections: undefined }
            : { matched: false };
        },
      }),
    };
    const pat: string = "HELLO";
    const matched     = isMatching(pat, "hello");
    return matched.assert(isTrue) && customCalled.assert(isTrue);
  });

  test("explicit evidence override takes precedence", () => {
    let overrideCalled                     = false;
    const override: PatternMatcher<number> = {
      prepare: (): PreparedPattern => ({
        captures: { mode: "none" },
        test: (value, present) => {
          overrideCalled = true;
          return present && typeof value === "number" && value > 10
            ? { matched: true, selections: undefined }
            : { matched: false };
        },
      }),
    };
    const matched = isMatching(999, 20, override);
    return matched.assert(isTrue) && overrideCalled.assert(isTrue);
  });

  test("generic evidence forwarding", () => {
    const value: Event = { kind: "b", label: "ok" };
    const matcher: PatternMatcher<{ readonly kind: "b"; readonly label: "ok" }> = {
      prepare: (pattern): PreparedPattern => ({
        captures: { mode: "none" },
        test: (candidate, present) =>
          present &&
          typeof candidate === "object" &&
          candidate !== null &&
          (candidate as Event).kind === pattern.kind &&
          (candidate as { label: string }).label === pattern.label
            ? { matched: true, selections: undefined }
            : { matched: false },
      }),
    };
    const result = runGeneric(value, { kind: "b", label: "ok" }, (x) => x.label, matcher);
    return (result === "ok").assert(isTrue);
  });

  test("cross-module unique symbol object key derives and matches", () => {
    const hit  = isMatching({ [tagKey]: "ok", count: _ }, { [tagKey]: "ok", count: 7 });
    const miss = isMatching({ [tagKey]: "ok", count: _ }, { [tagKey]: "nope", count: 7 });
    return hit.assert(isTrue) && miss.assert(isFalse);
  });

  test("isMatching returns plain boolean with rejecting guard and union literal", () => {
    const rejectingGuard = Guard<number>((u): u is number => typeof u === "number" && u > 0);
    const dynamicLit     = "a" as "a" | "b";
    const r1             = isMatching(pType<number>(rejectingGuard), 0);
    const r2             = isMatching(pType<number>(rejectingGuard), 5);
    const r3             = isMatching(dynamicLit, "b");
    const r4             = isMatching(dynamicLit, "a");
    return r1.assert(isFalse) && r2.assert(isTrue) && r3.assert(isFalse) && r4.assert(isTrue);
  });

  suite("guard-backed P.type patterns", () => {
    test("P and Pattern expose identical type constructor and auto-derive Guard", () => {
      const strPat    = P.type<string>();
      const numPat    = Pattern.type<number>();
      const structPat = P.type<{ a: number; b: string }>();
      return (
        (P === Pattern).assert(isTrue) &&
        isMatching(strPat, "hi").assert(isTrue) &&
        isMatching(strPat, 1).assert(isFalse) &&
        isMatching(numPat, 42).assert(isTrue) &&
        isMatching(numPat, "42").assert(isFalse) &&
        isMatching(structPat, { a: 1, b: "ok" }).assert(isTrue) &&
        isMatching(structPat, { a: 1, b: 2 }).assert(isFalse)
      );
    });

    test("supports local implicit Guard override", () => {
      let calls = 0;
      /** @@ implicit local */
      const positiveNumberGuard: Guard<number> = Guard<number>((u): u is number => {
        calls += 1;
        return typeof u === "number" && u > 0;
      });
      const pat                 = P.type<number>();
      const callsAfterConstruct = calls;
      const rNeg                = isMatching(pat, -5);
      const rPos                = isMatching(pat, 5);
      return (
        callsAfterConstruct.assert(strictEqualTo(0)) &&
        rNeg.assert(isFalse) &&
        rPos.assert(isTrue) &&
        calls.assert(strictEqualTo(2))
      );
    });

    test("supports generic forwarding of Guard<A>", () => {
      const evenGuard = Guard<number>((u): u is number => typeof u === "number" && u % 2 === 0);
      const pat       = makeTypePatternGeneric(evenGuard);
      return isMatching(pat, 4).assert(isTrue) && isMatching(pat, 3).assert(isFalse);
    });

    test("defers guard invocation until execution and propagates thrown errors", () => {
      let calls           = 0;
      const boom          = new Error("guard boom");
      const throwingGuard = Guard<number>((_u): _u is number => {
        calls += 1;
        throw boom;
      });
      const pat     = P.type<number>(throwingGuard);
      const builder = match(1 as number | string).with(pat, (n) => {
        type _Narrowed = Assert<Equal<typeof n, number>>;
        return n;
      });
      const callsAfterBuild = calls;
      let caught: unknown;
      try {
        builder.otherwise(() => -1);
      } catch (err) {
        caught = err;
      }
      return (
        callsAfterBuild.assert(strictEqualTo(0)) && calls.assert(strictEqualTo(1)) && (caught === boom).assert(isTrue)
      );
    });
  });
});
