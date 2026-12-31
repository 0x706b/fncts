export type InvalidPatternCategory =
  "UnsupportedShape" | "CyclicPattern" | "InvalidCapture" | "MissingField" | "UnexpectedField" | "EmptyLogical";

const INVALID_PATTERN_MESSAGES: Readonly<Record<InvalidPatternCategory, string>> = {
  UnsupportedShape: "Invalid pattern: unsupported pattern shape",
  CyclicPattern: "Invalid pattern: cyclic pattern is not supported",
  InvalidCapture: "Invalid pattern: invalid capture composition",
  MissingField: "Invalid pattern: missing declared field",
  UnexpectedField: "Invalid pattern: unexpected own enumerable field",
  EmptyLogical: "Invalid pattern: logical combinator requires at least one member",
};

export class InvalidPatternError extends Error {
  override readonly name = "InvalidPatternError";
  readonly category: InvalidPatternCategory;

  constructor(category: InvalidPatternCategory) {
    super(INVALID_PATTERN_MESSAGES[category]);
    this.category = category;
  }
}

export class NonExhaustiveMatchError extends Error {
  override readonly name = "NonExhaustiveMatchError";

  constructor() {
    super("Non-exhaustive pattern match");
  }
}
