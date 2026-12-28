/**
 * @@ fluent fncts.io.Logger filterLogLevel
 */
export function filterLogLevel<Message, Output>(
  self: Logger<Message, Output>,
  p: Predicate<LogLevel>,
): Logger<Message, Maybe<Output>> {
  return new Logger((trace, fiberId, logLevel, message, cause, context, spans, annotations) => {
    if (p(logLevel)) {
      return Just(self.log(trace, fiberId, logLevel, message, cause, context, spans, annotations));
    } else {
      return Nothing();
    }
  });
}

/**
 * @@ fluent fncts.io.Logger map
 */
export function map<Message, Output, B>(self: Logger<Message, Output>, f: (_: Output) => B): Logger<Message, B> {
  return new Logger((trace, fiberId, logLevel, message, cause, context, spans, annotations) =>
    f(self.log(trace, fiberId, logLevel, message, cause, context, spans, annotations)),
  );
}
