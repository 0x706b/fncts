import { showAST } from "@fncts/schema/Show";
import { assert } from "vitest";

suite("Show interpreter", () => {
  test("lazy schemas never evaluate their AST, even in verbose mode", () => {
    let calls = 0;
    const ast = AST.createLazy(() => {
      calls++;
      throw new Error("must not evaluate");
    });
    assert.strictEqual(showAST()(ast), "<lazy schema>");
    assert.strictEqual(showAST(true)(ast), "<lazy schema>");
    assert.strictEqual(calls, 0);
    const annotated = AST.createLazy(() => ast, ASTAnnotationMap.empty.annotate(ASTAnnotation.Identifier, "Recursive"));
    assert.strictEqual(showAST()(annotated), "Recursive");
  });

  test("refined and validated index parameters use their underlying key type", () => {
    const refined   = AST.createRefinement(AST.stringKeyword, (s: string) => s.length > 0);
    const validated = AST.createValidation(refined, Vector.empty());
    assert.strictEqual(
      showAST()(AST.createRecord(refined, AST.numberKeyword, true)),
      "{ readonly [x: string]: number }",
    );
    assert.strictEqual(
      showAST()(AST.createRecord(validated, AST.numberKeyword, true)),
      "{ readonly [x: string]: number }",
    );
  });

  test("enums report their value count and close the description", () => {
    const ast = AST.createEnum(Vector(["a", 1] as const, ["b", "two"] as const));
    assert.strictEqual(showAST()(ast), '<enum 2 value(s): 1 | "two">');
  });

  test("mutable rest tuples have no leading space", () => {
    const fixed = Vector(AST.createElement(AST.booleanKeyword, false));
    for (const isReadonly of [false, true]) {
      const prefix = isReadonly ? "readonly " : "";
      assert.strictEqual(
        showAST()(AST.createTuple(fixed, Just(Vector(AST.stringKeyword)), isReadonly)),
        `${prefix}[boolean, ...string[]]`,
      );
      assert.strictEqual(
        showAST()(AST.createTuple(fixed, Just(Vector(AST.stringKeyword, AST.numberKeyword)), isReadonly)),
        `${prefix}[boolean, ...string[], number]`,
      );
      assert.strictEqual(
        showAST()(AST.createTuple(Vector.empty(), Just(Vector(AST.stringKeyword, AST.numberKeyword)), isReadonly)),
        `${prefix}[...string[], number]`,
      );
    }
  });
});
