/**
 * @@ type fncts.LogSpan
 * @@ companion fncts.LogSpanOps
 */
export class LogSpan {
  constructor(
    readonly label: string,
    readonly startTime: number,
  ) {}
}

/**
 * @@ pipeable fncts.LogSpan render
 */
export function render(now: number) {
  return (self: LogSpan): string => {
    let s = "";
    if (self.label.indexOf(" ") < 0) {
      s += self.label;
    } else {
      s += '"';
      s += self.label;
      s += '"';
    }
    s += "=";
    s += (now - self.startTime).toString();
    s += "ms";
    return s;
  };
}
