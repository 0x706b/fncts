/**
 * @@ fluent fncts.io.IO delay
 */
export function delay<R, E, A>(self: IO<R, E, A>, duration: Lazy<Duration>): IO<R, E, A> {
  return IO.sleep(duration) > self;
}
