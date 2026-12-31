import { Headers, HeadersTypeId, isHeaders } from "@fncts/http/Headers";
import { isSocketCloseError, SocketCloseError, SocketCloseErrorTypeId } from "@fncts/http/Socket";
import { describe, expect, it } from "vitest";

function checkNegative(guard: (u: unknown) => boolean, typeId: symbol, sample: object) {
  const shadowed = Object.create(Object.getPrototypeOf(sample));
  Object.assign(shadowed, sample);
  Object.defineProperty(shadowed, typeId, { value: typeId, configurable: true });
  const wrongInherited = Object.create({ [typeId]: Symbol.for("wrong") });

  expect(guard(Object.create({ [typeId]: typeId }))).toBe(true);
  expect(guard({ ...sample })).toBe(false);
  expect(guard({ [typeId]: typeId })).toBe(false);
  expect(guard(shadowed)).toBe(false);
  expect(guard(wrongInherited)).toBe(false);
  expect(guard({})).toBe(false);
  expect(guard(null)).toBe(false);
  expect(guard(undefined)).toBe(false);
  expect(guard(0)).toBe(false);
  expect(guard("str")).toBe(false);
  expect(guard(true)).toBe(false);
  expect(guard(Symbol())).toBe(false);
}

describe("http identity guards", () => {
  it("isHeaders accepts genuine Headers and rejects invalid inputs", () => {
    class DerivedHeaders extends Headers {}

    const headers = Headers({ "content-type": "text/plain" });
    expect(isHeaders(headers)).toBe(true);
    expect(isHeaders(new DerivedHeaders(headers.backing))).toBe(true);
    checkNegative(isHeaders, HeadersTypeId, headers);
  });

  it("isSocketCloseError accepts genuine SocketCloseError and rejects invalid inputs", () => {
    class DerivedError extends SocketCloseError {}

    const err = new SocketCloseError("Close", 1000, "normal", undefined);
    expect(isSocketCloseError(err)).toBe(true);
    expect(isSocketCloseError(new DerivedError("Close", 1000, "normal", undefined))).toBe(true);
    checkNegative(isSocketCloseError, SocketCloseErrorTypeId, err);
  });
});
