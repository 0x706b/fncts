export function rejectUnsupportedDerivations() {
  // @ts-expect-error number index signatures are unsupported
  Derive<Schema<Record<number, string>>>();
  // @ts-expect-error number index signatures remain unsupported alongside literal keys
  Derive<Schema<Record<number | "a", string>>>();
  // @ts-expect-error structs with number index signatures are unsupported
  Derive<Schema<{ a: string; [n: number]: string }>>();
  // @ts-expect-error variadic tuples are not fixed tuples
  Derive<Schema<[string, ...number[]]>>();
}
