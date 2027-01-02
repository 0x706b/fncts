import type { Lazy, Transform, Tuple, TypeLiteral } from "@fncts/schema/AST";

import {
  IndexError,
  KeyError,
  TransformationError,
  TupleError,
  TypeError,
  TypeLiteralError,
} from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema lazy", () => {
  test("decodes a recursive category tree", () => {
    interface Category {
      readonly name: string;
      readonly subcategories: ReadonlyArray<Category>;
    }

    const Category: Schema<Category> = Schema.lazy<Category>(() =>
      Schema.struct({
        name: Schema.string,
        subcategories: Schema.array(Category),
      }),
    );

    return expectDecodeSuccess(
      Category,
      { name: "root", subcategories: [{ name: "child", subcategories: [] }] },
      { name: "root", subcategories: [{ name: "child", subcategories: [] }] },
    );
  });

  test("decodes a deeply nested category tree", () => {
    interface Category {
      readonly name: string;
      readonly subcategories: ReadonlyArray<Category>;
    }

    const Category: Schema<Category> = Schema.lazy<Category>(() =>
      Schema.struct({
        name: Schema.string,
        subcategories: Schema.array(Category),
      }),
    );

    const deep = {
      name: "a",
      subcategories: [
        {
          name: "b",
          subcategories: [{ name: "c", subcategories: [] }],
        },
      ],
    };

    return expectDecodeSuccess(Category, deep, deep);
  });

  test("fails decode when a recursive field has the wrong type", () => {
    interface Category {
      readonly name: string;
      readonly subcategories: ReadonlyArray<Category>;
    }

    const Category: Schema<Category> = Schema.lazy<Category>(() =>
      Schema.struct({
        name: Schema.string,
        subcategories: Schema.array(Category),
      }),
    );

    const result = Category.decode({ name: 123, subcategories: [] }).match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(9));
  });

  test("fails decode when root input is not an object", () => {
    interface Category {
      readonly name: string;
      readonly subcategories: ReadonlyArray<Category>;
    }

    const Category: Schema<Category> = Schema.lazy<Category>(() =>
      Schema.struct({
        name: Schema.string,
        subcategories: Schema.array(Category),
      }),
    );

    return expectDecodeFailure(Category, "not an object", TypeError(AST.unknownRecord, "not an object"));
  });

  test("encodes transformed fields at every depth of a recursive tree", () => {
    interface Category {
      readonly id: number;
      readonly subcategories: ReadonlyArray<Category>;
    }

    const idSchema = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => ParseResult.succeed(String(n)),
    );

    const Category: Schema<Category> = Schema.lazy<Category>(() =>
      Schema.struct({
        id: idSchema,
        subcategories: Schema.array(Category),
      }),
    );

    return expectEncodeSuccess(
      Category,
      {
        id: 1,
        subcategories: [
          {
            id: 2,
            subcategories: [{ id: 3, subcategories: [] }],
          },
        ],
      },
      {
        id: "1",
        subcategories: [
          {
            id: "2",
            subcategories: [{ id: "3", subcategories: [] }],
          },
        ],
      },
    );
  });

  test("reports the nested path when encoding an invalid child in a recursive tree", () => {
    interface Category {
      readonly id: number;
      readonly subcategories: ReadonlyArray<Category>;
    }

    const cause    = TypeError(AST.stringKeyword, -1);
    const idSchema = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => (n < 0 ? ParseResult.fail(cause) : ParseResult.succeed(String(n))),
    );

    let subcategoriesAST!: Tuple;
    let bodyAST!: TypeLiteral;
    const Category: Schema<Category> = Schema.lazy<Category>(() => {
      const subcategories = Schema.array(Category);
      subcategoriesAST    = subcategories.ast as Tuple;
      const body          = Schema.struct({
        id: idSchema,
        subcategories,
      });
      bodyAST = body.ast as TypeLiteral;
      return body;
    });

    (Category.ast as Lazy).getAST();
    const child = { id: -1, subcategories: [] };
    const root  = { id: 1, subcategories: [child] };

    return expectEncodeFailure(
      Category,
      root,
      TypeLiteralError(
        bodyAST,
        root,
        Vector(
          KeyError(
            AST.createLiteral("subcategories"),
            "subcategories",
            TupleError(
              subcategoriesAST,
              root.subcategories,
              Vector(
                IndexError(
                  0,
                  TypeLiteralError(
                    bodyAST,
                    child,
                    Vector(
                      KeyError(
                        AST.createLiteral("id"),
                        "id",
                        TransformationError(idSchema.ast as Transform, -1, "Transformation", cause),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        { id: "1" },
      ),
    );
  });
});
