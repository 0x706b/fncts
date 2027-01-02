import {} from "@fncts/schema/Guard";
import { anything, isFalse, isTrue } from "@fncts/test/control/Assertion";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema templateLiteral", () => {
  test("decodes strings matching a literal prefix and string part", () => {
    const schema = Schema.templateLiteral(Schema.literal("user:"), Schema.string);

    return expectDecodeSuccess(schema, "user:123", "user:123") && expectDecodeSuccess(schema, "user:abc", "user:abc");
  });

  test("decodes strings matching a literal prefix and numeric part", () => {
    const schema = Schema.templateLiteral(Schema.literal("id-"), Schema.number);

    return expectDecodeSuccess(schema, "id-1", "id-1") && expectDecodeSuccess(schema, "id-42", "id-42");
  });

  test("matches and rejects strings across decode, encode, and guard for multi-part templates", () => {
    const schema = Schema.templateLiteral(Schema.literal("http://"), Schema.string, Schema.literal(".com"));

    return (
      expectDecodeSuccess(schema, "http://example.com", "http://example.com") &&
      expectEncodeSuccess(schema, "http://example.com", "http://example.com") &&
      schema.is("http://example.com").assert(isTrue) &&
      expectDecodeFailure(schema, "http://exampleXcom", ParseError.TypeError(schema.ast, "http://exampleXcom")) &&
      expectEncodeFailure(schema, "http://exampleXcom", anything) &&
      schema.is("http://exampleXcom").assert(isFalse)
    );
  });

  test("escapes regex metacharacters in fixed text", () => {
    const schema = Schema.templateLiteral(
      Schema.literal("["),
      Schema.string,
      Schema.literal("\\"),
      Schema.number,
      Schema.literal(".com"),
    );

    const validChecks = ["[foo\\42.com", "[bar\\3.14.com"]
      .map(
        (valid) =>
          expectDecodeSuccess(schema, valid, valid) &&
          expectEncodeSuccess(schema, valid, valid) &&
          schema.is(valid).assert(isTrue),
      )
      .reduce((a, b) => a && b);

    const invalidChecks = [
      "[foo\\42Xcom",
      "prefix[foo\\42.com",
      "[foo\\42.comsuffix",
      "[foo\\abc.com",
      "[foo42.com",
      "foo\\42.com",
    ]
      .map(
        (invalid) =>
          expectDecodeFailure(schema, invalid, ParseError.TypeError(schema.ast, invalid)) &&
          expectEncodeFailure(schema, invalid, anything) &&
          schema.is(invalid).assert(isFalse),
      )
      .reduce((a, b) => a && b);

    return validChecks && invalidChecks;
  });

  test("fails decode when template prefix does not match", () => {
    const schema = Schema.templateLiteral(Schema.literal("user:"), Schema.string);

    return expectDecodeFailure(schema, "admin:123", ParseError.TypeError(schema.ast, "admin:123"));
  });

  test("fails decode when template input is not a string", () => {
    const schema = Schema.templateLiteral(Schema.literal("prefix-"), Schema.number);

    return expectDecodeFailure(schema, 42, ParseError.TypeError(schema.ast, 42));
  });
});
