import { Console } from "@fncts/io/Console";
/**
 * @@ static fncts.io.IOOps consoleWith
 */
export function consoleWith<R, E, A>(f: (console: Console) => IO<R, E, A>, __tsplusTrace?: string): IO<R, E, A> {
  return IOEnv.services.getWith((services) => f(services.get(Console.Tag)));
}
/**
 * @@ static fncts.io.IOOps console
 */
export const console = IO.consoleWith(IO.succeedNow);
