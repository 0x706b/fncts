/**
 * @@ type fncts.io.Console
 * @@ companion fncts.io.ConsoleOps
 */
export abstract class Console {
  abstract show(...data: unknown[]): UIO<void>;
  abstract print(line: string): UIO<void>;
  abstract error(line: string): UIO<void>;
}

/**
 * @@ static fncts.io.ConsoleOps Tag
 * @@ implicit
 */
export const ConsoleTag = Tag<Console>("fncts.io.Console");
