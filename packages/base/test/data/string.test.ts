suite("String", () => {
  suite("curried static combinators", () => {
    test("surround", String.surround("`")("hello").assert(strictEqualTo("`hello`")));
    test("unappend", String.unappend("!")("hello!").assert(strictEqualTo("hello")));
    test("unsurround", String.unsurround('"')('"hello"').assert(strictEqualTo("hello")));
    test("under", String.under((cs) => cs.reverse())("abc").assert(strictEqualTo("cba")));
  });
});
