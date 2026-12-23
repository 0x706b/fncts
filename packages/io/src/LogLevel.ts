/**
 * @@ type fncts.LogLevel
 * @@ companion fncts.LogLevelOps
 */
export class LogLevel {
  constructor(
    readonly ordinal: number,
    readonly label: string,
    readonly syslog: number,
  ) {}
}

/**
 * @@ pipeable fncts.LogLevel lt
 * @@ pipeable-operator fncts.LogLevel <
 */
export function lt(that: LogLevel) {
  return (self: LogLevel): boolean => {
    return self.ordinal < that.ordinal;
  };
}

/**
 * @@ pipeable fncts.LogLevel lte
 * @@ pipeable-operator fncts.LogLevel <=
 */
export function lte(that: LogLevel) {
  return (self: LogLevel): boolean => {
    return self.ordinal <= that.ordinal;
  };
}

/**
 * @@ pipeable fncts.LogLevel gte
 * @@ pipeable-operator fncts.LogLevel >=
 */
export function gte(that: LogLevel) {
  return (self: LogLevel): boolean => {
    return self.ordinal >= that.ordinal;
  };
}

/**
 * @@ pipeable fncts.LogLevel gt
 * @@ pipeable-operator fncts.LogLevel >
 */
export function gt(that: LogLevel) {
  return (self: LogLevel): boolean => {
    return self.ordinal > that.ordinal;
  };
}

/**
 * @@ static fncts.LogLevelOps All
 */
export const All = new LogLevel(Number.MIN_SAFE_INTEGER, "ALL", 0);

/**
 * @@ static fncts.LogLevelOps Fatal
 */
export const Fatal = new LogLevel(50000, "FATAL", 2);

/**
 * @@ static fncts.LogLevelOps Error
 */
export const Error = new LogLevel(40000, "ERROR", 3);

/**
 * @@ static fncts.LogLevelOps Warning
 */
export const Warning = new LogLevel(30000, "WARN", 4);

/**
 * @@ static fncts.LogLevelOps Info
 */
export const Info = new LogLevel(20000, "INFO", 6);

/**
 * @@ static fncts.LogLevelOps Debug
 */
export const Debug = new LogLevel(10000, "DEBUG", 7);

/**
 * @@ static fncts.LogLevelOps Trace
 */
export const Trace = new LogLevel(0, "TRACE", 7);

/**
 * @@ static fncts.LogLevelOps None
 */
export const None = new LogLevel(Number.MAX_SAFE_INTEGER, "NONE", 7);
