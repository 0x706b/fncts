import type { ExecutionResult } from "@fncts/test/data/ExecutionResult";
import type { TestFailure } from "@fncts/test/data/TestFailure";
import type { TestSuccess } from "@fncts/test/data/TestSuccess";

import { matchTag } from "@fncts/base/util/pattern";
import { render } from "@fncts/test/control/DefaultTestReporter/render";
import { silent } from "@fncts/test/control/TestAnnotationRenderer";
import { ConsoleRenderer } from "@fncts/test/control/TestRenderer/ConsoleRenderer";
import { ExecutedSpec } from "@fncts/test/data/ExecutedSpec";
import { Summary } from "@fncts/test/data/Summary";

/**
 * @@ type fncts.test.SummaryBuilder
 */
export interface SummaryBuilderOps {}

export const SummaryBuilder: SummaryBuilderOps = {};

/**
 * @@ static fncts.test.SummaryBuilder buildSummary
 */
export function buildSummary<E>(executedSpec: ExecutedSpec<E>): UIO<Summary> {
  const success = countTestResults(executedSpec, (_) =>
    _.match(
      () => false,
      (_) => _._tag === "Succeeded",
    ),
  );
  const fail   = countTestResults(executedSpec, (_) => _.isLeft());
  const ignore = countTestResults(executedSpec, (_) =>
    _.match(
      () => false,
      (_) => _._tag === "Ignored",
    ),
  );
  const failures = extractFailures(executedSpec);
  return failures
    .foldLeft(IO.succeedNow(Vector.empty<ExecutionResult>()), (accIO, failure) =>
      accIO.zipWith(render(failure), (acc, next) => acc.concat(next)),
    )
    .flatMap((executionResults) => ConsoleRenderer.render(executionResults, silent))
    .map((lines) => new Summary(success, fail, ignore, lines.join("\n")));
}

function countTestResults<E>(
  executedSpec: ExecutedSpec<E>,
  predicate: (r: Either<TestFailure<E>, TestSuccess>) => boolean,
): number {
  return executedSpec.fold(
    matchTag({
      Labeled: ({ spec }) => spec,
      Multiple: ({ specs }) => specs.foldLeft(0, (b, a) => b + a),
      Test: ({ test }) => (predicate(test) ? 1 : 0),
    }),
  );
}

function extractFailures<E>(executedSpec: ExecutedSpec<E>): Vector<ExecutedSpec<E>> {
  return executedSpec.fold(
    matchTag({
      Labeled: ({ label, spec }) => spec.map((spec) => ExecutedSpec.labeled(spec, label)),
      Test: (c) => (c.test.isLeft() ? Vector.single(new ExecutedSpec(c)) : Vector.empty<ExecutedSpec<E>>()),
      Multiple: ({ specs }) => {
        const newSpecs = specs.flatMap(Conc.from);
        if (newSpecs.isNonEmpty) {
          return Vector.single(ExecutedSpec.multiple(newSpecs));
        }
        return Vector.empty<ExecutedSpec<E>>();
      },
    }),
  );
}
