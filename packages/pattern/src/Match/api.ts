import type { MatchHandler } from "@fncts/pattern/internal/captures";
import type {
  InitialRemaining,
  IsExhausted,
  ProjectRemaining,
  SubtractRemaining,
} from "@fncts/pattern/internal/coverage";
import type { Match, MatchBranch, MatchMode } from "@fncts/pattern/Match/definition";
import type { PatternMatcher } from "@fncts/pattern/PatternMatcher/definition";

import { NonExhaustiveMatchError } from "@fncts/pattern/errors";
import { MatchTypeId } from "@fncts/pattern/Match/definition";
import { AnonymousCaptureKey } from "@fncts/pattern/PatternMatcher/definition";

/**
 * @@ getter global match
 */
export function match<Input>(value: Input): Match<Input, InitialRemaining<Input>, never, "value"> {
  return {
    [MatchTypeId]: MatchTypeId,
    mode: "value",
    value,
    branches: [],
  };
}

/**
 * @@ static fncts.pattern.MatchOps type
 */
export function matchType<Input>(): Match<Input, InitialRemaining<Input>, never, "function"> {
  return {
    [MatchTypeId]: MatchTypeId,
    mode: "function",
    value: undefined,
    branches: [],
  };
}

/**
 * @@ fluent fncts.pattern.Match with
 */
export function withPattern<Input, Remaining, Output, Mode extends MatchMode, const P, R>(
  self: Match<Input, Remaining, Output, Mode>,
  pattern: P,
  handler: MatchHandler<ProjectRemaining<Remaining>, P, R>,
  /** @@ auto */ matcher: PatternMatcher<P>,
): Match<Input, SubtractRemaining<Remaining, P>, Output | R, Mode> {
  const prepared            = matcher.prepare(pattern, new WeakSet());
  const branch: MatchBranch = {
    _tag: "Pattern",
    prepared,
    handler: handler as (...args: any[]) => unknown,
  };
  return {
    [MatchTypeId]: MatchTypeId,
    mode: self.mode,
    value: self.value,
    branches: [...self.branches, branch],
  };
}

/**
 * @@ fluent fncts.pattern.Match when
 */
export function when<Input, Remaining, Output, Mode extends MatchMode, O extends ProjectRemaining<Remaining>, R>(
  self: Match<Input, Remaining, Output, Mode>,
  predicate: (value: ProjectRemaining<Remaining>) => value is O,
  handler: (value: O) => R,
): Match<Input, Remaining, Output | R, Mode>;
export function when<Input, Remaining, Output, Mode extends MatchMode, R>(
  self: Match<Input, Remaining, Output, Mode>,
  predicate: (value: ProjectRemaining<Remaining>) => boolean,
  handler: (value: ProjectRemaining<Remaining>) => R,
): Match<Input, Remaining, Output | R, Mode>;
export function when<Input, Remaining, Output, Mode extends MatchMode, R>(
  self: Match<Input, Remaining, Output, Mode>,
  predicate: (value: any) => boolean,
  handler: (value: any) => R,
): Match<Input, Remaining, Output | R, Mode> {
  const branch: MatchBranch = {
    _tag: "Predicate",
    predicate,
    handler,
  };
  return {
    [MatchTypeId]: MatchTypeId,
    mode: self.mode,
    value: self.value,
    branches: [...self.branches, branch],
  };
}

function evaluateBranches(
  branches: ReadonlyArray<MatchBranch>,
  input: unknown,
): { readonly matched: boolean; readonly value: unknown } {
  for (const branch of branches) {
    if (branch._tag === "Pattern") {
      const res = branch.prepared.test(input, true);
      if (res.matched) {
        const mode = branch.prepared.captures.mode;
        if (mode === "none") {
          return { matched: true, value: branch.handler(input) };
        }
        if (mode === "anonymous") {
          return { matched: true, value: branch.handler(res.selections?.[AnonymousCaptureKey], input) };
        }
        return { matched: true, value: branch.handler(res.selections, input) };
      }
    } else {
      if (branch.predicate(input)) {
        return { matched: true, value: branch.handler(input) };
      }
    }
  }
  return { matched: false, value: undefined };
}

/**
 * @@ fluent fncts.pattern.Match otherwise
 */
export function otherwise<Input, Remaining, Output, R>(
  self: Match<Input, Remaining, Output, "value">,
  handler: (value: ProjectRemaining<Remaining>) => R,
): Output | R;
export function otherwise<Input, Remaining, Output, R>(
  self: Match<Input, Remaining, Output, "function">,
  handler: (value: ProjectRemaining<Remaining>) => R,
): (input: Input) => Output | R;
export function otherwise<Input, Remaining, Output, Mode extends MatchMode, R>(
  self: Match<Input, Remaining, Output, Mode>,
  handler: (value: ProjectRemaining<Remaining>) => R,
): unknown {
  const branches = self.branches;
  if (self.mode === "function") {
    return (input: Input): Output | R => {
      const res = evaluateBranches(branches, input);
      if (res.matched) {
        return res.value as Output;
      }
      return handler(input as ProjectRemaining<Remaining>);
    };
  }
  const res = evaluateBranches(branches, self.value);
  if (res.matched) {
    return res.value as Output;
  }
  return handler(self.value as ProjectRemaining<Remaining>);
}

/**
 * @@ fluent fncts.pattern.Match run
 */
export function run<Input, Remaining, Output>(self: Match<Input, Remaining, Output, "value">): Output;
export function run<Input, Remaining, Output>(
  self: Match<Input, Remaining, Output, "function">,
): (input: Input) => Output;
export function run<Input, Remaining, Output, Mode extends MatchMode>(
  self: Match<Input, Remaining, Output, Mode>,
): unknown {
  const branches = self.branches;
  if (self.mode === "function") {
    return (input: Input): Output => {
      const res = evaluateBranches(branches, input);
      if (res.matched) {
        return res.value as Output;
      }
      throw new NonExhaustiveMatchError();
    };
  }
  const res = evaluateBranches(branches, self.value);
  if (res.matched) {
    return res.value as Output;
  }
  throw new NonExhaustiveMatchError();
}

/**
 * @@ fluent fncts.pattern.Match exhaustive
 */
export function exhaustive<Input, Remaining, Output>(
  self: Match<Input, Remaining, Output, "value">,
  ..._: IsExhausted<Remaining> extends true ? [] : [nonExhaustive: never]
): Output;
export function exhaustive<Input, Remaining, Output>(
  self: Match<Input, Remaining, Output, "function">,
  ..._: IsExhausted<Remaining> extends true ? [] : [nonExhaustive: never]
): (input: Input) => Output;
export function exhaustive<Input, Remaining, Output, Mode extends MatchMode>(
  self: Match<Input, Remaining, Output, Mode>,
  ..._args: unknown[]
): unknown {
  return run(self as any);
}

export function isMatching<const P>(pattern: P, value: unknown, /** @@ auto */ matcher: PatternMatcher<P>): boolean {
  const prepared = matcher.prepare(pattern, new WeakSet());
  return prepared.test(value, true).matched;
}
