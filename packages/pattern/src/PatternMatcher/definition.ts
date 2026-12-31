export const AnonymousCaptureKey = Symbol("@fncts/pattern/AnonymousCapture");
export type AnonymousCaptureKey = typeof AnonymousCaptureKey;

export interface CaptureFieldShape {
  readonly arrayDepth: number;
}

export type CaptureShape =
  | { readonly mode: "none" }
  | { readonly mode: "anonymous"; readonly arrayDepth: number }
  | { readonly mode: "named"; readonly fields: Readonly<Record<string, CaptureFieldShape>> };

export type MatchResult =
  | { readonly matched: false }
  | { readonly matched: true; readonly selections: Record<PropertyKey, unknown> | undefined };

export interface PreparedPattern {
  readonly captures: CaptureShape;
  readonly test: (value: unknown, present: boolean) => MatchResult;
}

/**
 * @@ type fncts.pattern.PatternMatcher
 * @@ derive nominal
 */
export interface PatternMatcher<P> {
  readonly prepare: (pattern: P, active: WeakSet<object>) => PreparedPattern;
}
