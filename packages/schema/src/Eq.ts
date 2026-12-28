import { globalValue } from "@fncts/base/data/Global";

import { ASTTag, concrete } from "./AST.js";
import { getKeysForIndexSignature, memoize } from "./utils.js";

/**
 * @@ getter fncts.schema.Schema equals
 */
export function equals<A>(self: Schema<A>): (a: A, b: A) => boolean {
  const eq = self.eq;
  return (a, b) => eq.equals(a, b);
}

/**
 * @@ getter fncts.schema.Schema eq
 */
export function eq<A>(self: Schema<A>): Eq<A> {
  return goMemo(self.ast);
}

const eqMemoMap = globalValue(Symbol.for("fncts.schema.Eq.eqMemoMap"), () => new WeakMap<AST, Eq<any>>());

function goMemo(ast: AST): Eq<any> {
  const memo = eqMemoMap.get(ast);
  if (memo) {
    return memo;
  }
  const eq = go(ast);
  eqMemoMap.set(ast, eq);
  return eq;
}

function go(ast: AST): Eq<any> {
  ast.concrete();
  switch (ast._tag) {
    case ASTTag.Declaration:
      return ast.annotations
        .get(ASTAnnotation.EqHook)
        .map((eq) => eq(...ast.typeParameters.map(goMemo)))
        .getOrElse(Eq.strict);
    case ASTTag.Literal:
    case ASTTag.UniqueSymbol:
    case ASTTag.UndefinedKeyword:
    case ASTTag.VoidKeyword:
    case ASTTag.UnknownKeyword:
    case ASTTag.AnyKeyword:
    case ASTTag.NumberKeyword:
    case ASTTag.BooleanKeyword:
    case ASTTag.BigIntKeyword:
    case ASTTag.SymbolKeyword:
    case ASTTag.ObjectKeyword:
    case ASTTag.TemplateLiteral:
    case ASTTag.StringKeyword:
      return Eq.strict;
    case ASTTag.NeverKeyword:
      return Eq.never as Eq<any>;
    case ASTTag.Tuple: {
      const elements = ast.elements.map((element) => {
        const eq = goMemo(element.type);
        return element.isOptional ? eq.undefinable : eq;
      });
      const rest = ast.rest.map((rest) => rest.map((ast) => goMemo(ast)));
      return Eq<Array<any>>({
        equals: (x, y) => {
          if (x.length !== y.length) {
            return false;
          }

          let i = 0;

          for (; i < elements.length && i < x.length; i++) {
            const eq = elements[i]!;
            const xi = x[i];
            const yi = y[i];
            if (!eq.equals(xi, yi)) {
              return false;
            }
          }

          if (rest.isJust()) {
            const head = rest.value.unsafeHead!;
            const tail = rest.value.tail;
            for (; i < x.length - tail.length; i++) {
              if (!head.equals(x[i], y[i])) {
                return false;
              }
            }
            for (let j = 0; j < tail.length; j++) {
              const idx = i + j;
              const eq  = tail[j]!;
              const xi  = x[idx];
              const yi  = y[idx];
              if (!eq.equals(xi, yi)) {
                return false;
              }
            }
          }

          return true;
        },
      });
    }
    case ASTTag.TypeLiteral: {
      const propertySignatureTypes = ast.propertySignatures.map((ps) => goMemo(ps.type));
      const indexSignatures        = ast.indexSignatures.map((is) => goMemo(is.type));
      const requiredEqs: Record<PropertyKey, Eq<any>> = {};
      const optionalEqs: Record<PropertyKey, Eq<any>> = {};
      for (let i = 0; i < propertySignatureTypes.length; i++) {
        const ps   = ast.propertySignatures[i]!;
        const name = ps.name;
        if (!ps.isOptional) {
          requiredEqs[name] = propertySignatureTypes[i]!;
        } else {
          optionalEqs[name] = propertySignatureTypes[i]!;
        }
      }
      let output = Eq.struct(requiredEqs, optionalEqs);

      for (let i = 0; i < indexSignatures.length; i++) {
        const type = indexSignatures[i]!;

        output = output.intersection(
          Eq<Record<PropertyKey, any>>({
            equals: (x, y) => {
              for (const key of getKeysForIndexSignature(x, ast.indexSignatures[i]!.parameter)) {
                if (
                  Object.prototype.hasOwnProperty.call(requiredEqs, key) ||
                  Object.prototype.hasOwnProperty.call(optionalEqs, key)
                ) {
                  continue;
                }
                if (!Object.prototype.hasOwnProperty.call(y, key) || !type.equals(x[key], y[key])) {
                  return false;
                }
              }
              for (const key of getKeysForIndexSignature(y, ast.indexSignatures[i]!.parameter)) {
                if (
                  Object.prototype.hasOwnProperty.call(requiredEqs, key) ||
                  Object.prototype.hasOwnProperty.call(optionalEqs, key)
                ) {
                  continue;
                }
                if (!Object.prototype.hasOwnProperty.call(x, key)) {
                  return false;
                }
              }

              return true;
            },
          }),
        );
      }
      return output;
    }
    case ASTTag.Union:
      return Eq.union(ast.types.map(goMemo).toArray);
    case ASTTag.Lazy: {
      const f   = () => goMemo(ast.getAST());
      const get = memoize<typeof f, Eq<any>>(f);
      return Eq({
        equals: (x, y) => get(f).equals(x, y),
      });
    }
    case ASTTag.Enum:
      return Eq.strict;
    case ASTTag.Transform:
      return goMemo(ast.to);
    case ASTTag.Refinement:
      return goMemo(ast.from);
    case ASTTag.Validation:
      return goMemo(ast.from);
  }
}
