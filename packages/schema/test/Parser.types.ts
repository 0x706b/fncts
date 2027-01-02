type AssertExact<A, B> = (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2 ? true : false;

export function verifyDecodeMaybeTypes(unknownValue: unknown) {
  const stringToNumber = Schema.string.transform(
    Schema.number,
    (s) => parseInt(s, 10),
    (n) => String(n),
  );

  const fromUnknown = stringToNumber.decodeMaybe(unknownValue);
  const fromString  = stringToNumber.decodeMaybe("42");

  const checkUnknown: AssertExact<typeof fromUnknown, Maybe<number>> = true;
  const checkString: AssertExact<typeof fromString, Maybe<number>>   = true;

  // @ts-expect-error decodeMaybe must not infer Maybe<unknown> from unknown input
  const rejectUnknown: AssertExact<typeof fromUnknown, Maybe<unknown>> = true;
  // @ts-expect-error decodeMaybe must not infer Maybe<string> from string input
  const rejectString: AssertExact<typeof fromString, Maybe<string>> = true;
  // @ts-expect-error decodeMaybe must not widen to any
  const rejectAny: AssertExact<typeof fromUnknown, any> = true;

  return { fromUnknown, fromString, checkUnknown, checkString, rejectUnknown, rejectString, rejectAny };
}
