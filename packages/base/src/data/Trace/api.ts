/**
 * @@ fluent fncts.Trace combine
 */
export function combine(self: Trace, that: Trace): Trace {
  return new Trace(self.fiberId.combine(that.fiberId), self.stackTrace.concat(that.stackTrace));
}

/**
 * @@ getter fncts.Trace toJS
 */
export function toJS(self: Trace): Conc<string> {
  return self.stackTrace.map((el) => el.show);
}
