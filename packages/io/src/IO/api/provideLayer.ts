/**
 * @@ fluent fncts.io.IO provideLayer
 */
export function provideLayer<E1, A, RIn, E, ROut>(
  self: IO<ROut, E1, A>,
  layer: Layer<RIn, E, ROut>,
  __tsplusTrace?: string,
): IO<RIn, E | E1, A> {
  return Scope.make.bracketExit(
    (scope) => layer.build(scope).flatMap((r) => self.provideEnvironment(r)),
    (scope, exit) => scope.close(exit),
  );
}
