/**
 * @@ fluent fncts.io.IO provideScope
 */
export function provideScope<R, E, A>(self: IO<R, E, A>, scope: Scope): IO<Exclude<R, Scope>, E, A> {
  return self.provideSomeService(scope, Scope.Tag);
}
