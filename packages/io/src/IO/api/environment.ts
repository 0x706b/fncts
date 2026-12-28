/**
 * Provides some of the environment required to run this `IO`,
 * leaving the remainder `R0`.
 *
 * @@ fluent fncts.io.IO contramapEnvironment
 */
export function contramapEnvironment<E, A, R0, R>(
  self: IO<R, E, A>,
  f: (r0: Environment<R0>) => Environment<R>,
  __tsplusTrace?: string,
): IO<R0, E, A> {
  return IO.environmentWithIO((r0: Environment<R0>) => self.provideEnvironment(f(r0)));
}

/**
 * Accesses the environment provided to an `IO`
 *
 * @@ static fncts.io.IOOps environment
 */
export function environment<R>(__tsplusTrace?: string): URIO<R, Environment<R>> {
  return IO.defer(FiberRef.currentEnvironment.get as URIO<R, Environment<R>>);
}

/**
 * Accesses the environment provided to an `IO`
 *
 * @@ static fncts.io.IOOps environmentWith
 */
export function environmentWith<R, A>(f: (_: Environment<R>) => A, __tsplusTrace?: string): URIO<R, A> {
  return IO.environment<R>().map(f);
}

/**
 * Effectfully accesses the environment provided to an `IO`
 *
 * @@ static fncts.io.IOOps environmentWithIO
 */
export function environmentWithIO<R0, R, E, A>(
  f: (r: Environment<R0>) => IO<R, E, A>,
  __tsplusTrace?: string,
): IO<R | R0, E, A> {
  return IO.environment<R0>().flatMap(f);
}

/**
 * Provides all of the environment required to compute a MonadEnv
 *
 * Provides the `IO` with its required environment, which eliminates
 * its dependency on `R`.
 *
 * @@ fluent fncts.io.IO provideEnvironment
 */
export function provideEnvironment<E, A, R>(self: IO<R, E, A>, r: Environment<R>, __tsplusTrace?: string): FIO<E, A> {
  return FiberRef.currentEnvironment.locallyWith((_) => _.union(r))(self as FIO<E, A>);
}

/**
 * @@ fluent fncts.io.IO provideSomeEnvironment
 */
export function provideSomeEnvironment<R, E, A, R0>(
  self: IO<R, E, A>,
  environment: Environment<R0>,
  __tsplusTrace?: string,
): IO<Exclude<R, R0>, E, A> {
  return self.contramapEnvironment((r0) => r0.union(environment));
}

/**
 * @@ fluent fncts.io.IO provideService
 */
export function provideService<E, A, T>(self: IO<T, E, A>, service: T, tag: Tag<T>, __tsplusTrace?: string): FIO<E, A> {
  return self.provideEnvironment(Environment().add(service, tag));
}

/**
 * @@ fluent fncts.io.IO provideSomeService
 */
export function provideSomeService<R, E, A, T>(
  self: IO<R, E, A>,
  service: T,
  tag: Tag<T>,
  __tsplusTrace?: string,
): IO<Exclude<R, T>, E, A> {
  return self.contramapEnvironment((r: Environment<Exclude<R, T>>) => r.add(service, tag) as Environment<R>);
}

/**
 * @@ static fncts.io.IOAspects provideSomeService
 */
export function provideSomeServiceStatic<T>(service: T, tag: Tag<T>, __tsplusTrace?: string) {
  return <R, E, A>(self: IO<R, E, A>): IO<Exclude<R, T>, E, A> => {
    return provideSomeService(self, service, tag, __tsplusTrace);
  };
}

/**
 * @@ static fncts.io.IOOps service
 */
export function service<T>(tag: Tag<T>, __tsplusTrace?: string): IO<T, never, T> {
  return IO.serviceWithIO(IO.succeedNow, tag);
}
/**
 * @@ static fncts.io.IOOps serviceWith
 */
export function serviceWith<S, A>(f: (service: S) => A, tag: Tag<S>, __tsplusTrace?: string): IO<S, never, A> {
  return IO.serviceWithIO((s) => IO.succeedNow(f(s)), tag);
}
/**
 * @@ static fncts.io.IOOps serviceWithIO
 */
export function serviceWithIO<T, R, E, A>(
  f: (service: T) => IO<R, E, A>,
  tag: Tag<T>,
  __tsplusTrace?: string,
): IO<R | T, E, A> {
  return IO.defer(FiberRef.currentEnvironment.get.flatMap((environment) => f(environment.unsafeGet(tag))));
}
