import type { Possible } from "@fncts/pattern/internal/types";
import type { NotPattern, OptionalPattern, PrimitivePattern, WildcardPattern } from "@fncts/pattern/Pattern";

import { match } from "@fncts/pattern/Match";
import { P } from "@fncts/pattern/Pattern";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type _OptionalUnknown = [
  Assert<Equal<Possible<unknown, OptionalPattern<PrimitivePattern<"string">>>, string | undefined>>,
  Assert<Equal<Possible<unknown, OptionalPattern<"ok">>, "ok" | undefined>>,
  Assert<Equal<Possible<number, OptionalPattern<PrimitivePattern<"number">>>, number>>,
  Assert<Equal<Possible<any, OptionalPattern<"ok">>, any>>,
  Assert<Equal<Possible<never, OptionalPattern<"ok">>, never>>,
];

type _RequiredMatchedProperties = [
  Assert<Equal<Possible<{ x?: string }, { x: undefined }>, { x: undefined }>>,
  Assert<Equal<Possible<{ readonly x?: string }, { x: WildcardPattern }>, { readonly x: string | undefined }>>,
  Assert<Equal<Possible<{ x?: 0 | 1 }, { x: NotPattern<1> }>, { x: 0 | undefined }>>,
  Assert<Equal<Possible<{ x?: string }, { x: PrimitivePattern<"string"> }>, { x: string }>>,
  Assert<Equal<Possible<{ readonly x?: "ok" | "no" }, { x: OptionalPattern<"ok"> }>, { readonly x?: "ok" }>>,
  Assert<Equal<Possible<{ x: string | undefined }, { x: WildcardPattern }>, { x: string | undefined }>>,
];

type OpenCandidate =
  { readonly kind: "closed"; readonly value: number } | { readonly kind: "open"; readonly label: string };
type MatchedOpenCandidate =
  { readonly kind: "closed"; readonly value: 1 } | { readonly kind: "open"; readonly label: string };

type _OpenCandidateShapes = [
  Assert<Equal<Possible<OpenCandidate, { value: 1 }>, MatchedOpenCandidate>>,
  Assert<Equal<Possible<{ readonly kind: "open" }, { extra: 1 }>, { readonly kind: "open" }>>,
  Assert<Equal<Possible<OpenCandidate, { kind: "closed"; value: "no" }>, never>>,
  Assert<Equal<Possible<{ readonly kind: "open" }, { extra: OptionalPattern<1> }>, { readonly kind: "open" }>>,
  Assert<Equal<Possible<{ [key: string]: number }, { value: "no" }>, never>>,
];

type TemplateInput = "item-1" | "item-2" | "other";
type _NegatedTemplatePatterns = [
  Assert<Equal<Possible<TemplateInput, NotPattern<`item-${number}`>>, TemplateInput>>,
  Assert<Equal<Possible<`item-${number}`, NotPattern<`item-${number}`>>, `item-${number}`>>,
  Assert<Equal<Possible<"a1" | "b2", NotPattern<`${string}${number}`>>, "a1" | "b2">>,
  Assert<Equal<Possible<TemplateInput, NotPattern<"item-1">>, "item-2" | "other">>,
];

suite("successful input typing", () => {
  test("optional unknown input retains undefined in the handler", () => {
    const result = match(undefined as unknown)
      .with(P.optional(P.string), (value) => {
        type _Value = Assert<Equal<typeof value, string | undefined>>;
        return value === undefined;
      })
      .otherwise(() => false);
    return result.assert(isTrue);
  });

  test("a required matched optional property retains present undefined", () => {
    const input: { readonly x?: string } = { x: undefined };
    const result = input.match
      .with({ x: P._ }, (value) => {
        type _Value = Assert<Equal<typeof value, { readonly x: string | undefined }>>;
        return Object.hasOwn(value, "x") && value.x === undefined;
      })
      .otherwise(() => false);
    return result.assert(isTrue);
  });

  test("a union member can match an undeclared own property", () => {
    const input  = { kind: "open", label: "kept", value: 1 } as const;
    const result = (input as OpenCandidate).match
      .with({ value: 1 }, (value) => {
        type _Value = Assert<Equal<typeof value, MatchedOpenCandidate>>;
        return value.kind;
      })
      .otherwise(() => "miss");
    return result.assert(strictEqualTo("open"));
  });

  test("a template-typed literal does not exclude all matching strings under not", () => {
    const pattern = "item-1" as `item-${number}`;
    const result  = match("item-2" as TemplateInput)
      .with(P.not(pattern), (value) => {
        type _Value = Assert<Equal<typeof value, TemplateInput>>;
        return value;
      })
      .otherwise(() => "miss");
    return result.assert(strictEqualTo("item-2"));
  });
});
