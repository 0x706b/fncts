import type { MutableVector } from "@fncts/base/collection/immutable/Vector";
import type { Validation as ValidationType } from "@fncts/base/data/Branded";
import type { EqualsContext } from "@fncts/base/data/Equatable";

import { show } from "@fncts/base/data/Showable";
import { memoize } from "@fncts/schema/utils";

import { ASTAnnotation } from "./ASTAnnotation.js";
import { ASTAnnotationMap } from "./ASTAnnotationMap.js";

export const ASTTypeId = Symbol.for("fncts.schema.AST");
export type ASTTypeId = typeof ASTTypeId;

export abstract class Annotated {
  readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty;
}

/**
 * @@ type fncts.schema.AST
 * @@ companion fncts.schema.ASTOps
 */
export abstract class AST extends Annotated implements Equatable {
  readonly [ASTTypeId]: ASTTypeId = ASTTypeId;

  abstract clone(newProperties: Partial<this>): AST;

  abstract [Symbol.equals](that: unknown, context: EqualsContext): boolean;

  toString(verbose: boolean = false): string {
    return this.show(verbose);
  }
}

export declare namespace AST {
  export interface Compiler<A> {
    (ast: AST): A;
  }

  export type Match<A> = {
    [K in Concrete["_tag"]]: (ast: Extract<Concrete, { _tag: K }>, compile: Compiler<A>) => A;
  };
}

export const enum ASTTag {
  Declaration,
  Literal,
  UniqueSymbol,
  UndefinedKeyword,
  VoidKeyword,
  NeverKeyword,
  UnknownKeyword,
  AnyKeyword,
  StringKeyword,
  NumberKeyword,
  BooleanKeyword,
  BigIntKeyword,
  SymbolKeyword,
  ObjectKeyword,
  Enum,
  TemplateLiteral,
  Tuple,
  TypeLiteral,
  Union,
  Lazy,
  Refinement,
  Transform,
  Validation,
}

export type Concrete =
  | Declaration
  | Literal
  | UniqueSymbol
  | UndefinedKeyword
  | VoidKeyword
  | NeverKeyword
  | UnknownKeyword
  | AnyKeyword
  | StringKeyword
  | NumberKeyword
  | BooleanKeyword
  | BigIntKeyword
  | SymbolKeyword
  | ObjectKeyword
  | Enum
  | TemplateLiteral
  | Tuple
  | TypeLiteral
  | Union
  | Lazy
  | Refinement
  | Transform
  | Validation;

/**
 * @@ fluent fncts.schema.AST concrete
 * @@ static fncts.schema.ASTOps concrete
 * @@ macro remove
 */
export function concrete(_: AST): asserts _ is Concrete {
  //
}

export function isAST(u: unknown): u is AST {
  return isObject(u) && ASTTypeId in u;
}

function hasTag<K extends Concrete["_tag"]>(u: unknown, tag: K): u is Extract<Concrete, { _tag: K }> {
  return isAST(u) && (u as Concrete)._tag === tag;
}

export function getAnnotations<V>(key: ASTAnnotation<V>) {
  return (self: Annotated): Maybe<V> => {
    return self.annotations.get(key);
  };
}

/*
 * Declaration
 */

/**
 * @@ type fncts.schema.AST.Declaration
 */
export class Declaration extends AST implements Equatable {
  readonly _tag = ASTTag.Declaration;
  constructor(
    readonly typeParameters: Vector<AST>,
    readonly decode: (
      ...typeParameters: ReadonlyArray<AST>
    ) => (input: any, options?: ParseOptions) => ParseResult<any>,
    readonly encode: (
      ...typeParameters: ReadonlyArray<AST>
    ) => (input: any, options?: ParseOptions) => ParseResult<any>,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new Declaration(
      newProperties.typeParameters ?? this.typeParameters,
      newProperties.decode ?? this.decode,
      newProperties.encode ?? this.encode,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Declaration) &&
      context.comparator(this.typeParameters, that.typeParameters) &&
      context.comparator(this.decode, that.decode) &&
      context.comparator(this.encode, that.encode) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createDeclaration
 */
export function createDeclaration(
  typeParameters: Vector<AST>,
  decode: (...typeParameters: ReadonlyArray<AST>) => (input: any, options?: ParseOptions) => ParseResult<any>,
  encode: (...typeParameters: ReadonlyArray<AST>) => (input: any, options?: ParseOptions) => ParseResult<any>,
  annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
): Declaration {
  return new Declaration(typeParameters, decode, encode, annotations);
}

/**
 * @@ fluent fncts.schema.AST isDeclaration
 */
export function isDeclaration(self: AST): self is Declaration {
  self.concrete();
  return self._tag === ASTTag.Declaration;
}

/*
 * Literal
 */

export type LiteralValue = string | number | boolean | null | bigint;

export class Literal extends AST implements Equatable {
  readonly _tag = ASTTag.Literal;
  constructor(
    readonly literal: LiteralValue,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new Literal(newProperties.literal ?? this.literal, newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Literal) &&
      context.comparator(this.literal, that.literal) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createLiteral
 */
export function createLiteral(literal: LiteralValue, annotations: ASTAnnotationMap = ASTAnnotationMap.empty): Literal {
  return new Literal(literal, annotations);
}

/**
 * @@ fluent fncts.schema.AST isLiteral
 */
export function isLiteral(self: AST): self is Literal {
  self.concrete();
  return self._tag === ASTTag.Literal;
}

/*
 * UniqueSymbol
 */

export class UniqueSymbol extends AST implements Equatable {
  readonly _tag = ASTTag.UniqueSymbol;
  constructor(
    readonly symbol: symbol,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new UniqueSymbol(newProperties.symbol ?? this.symbol, newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.UniqueSymbol) &&
      context.comparator(this.symbol, that.symbol) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createUniqueSymbol
 */
export function createUniqueSymbol(
  symbol: symbol,
  annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
): UniqueSymbol {
  return new UniqueSymbol(symbol, annotations);
}

/**
 * @@ fluent fncts.schema.AST isUniqueSymbol
 */
export function isUniqueSymbol(self: AST): self is UniqueSymbol {
  self.concrete();
  return self._tag === ASTTag.UniqueSymbol;
}

/*
 * UndefinedKeyword
 */

export class UndefinedKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.UndefinedKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new UndefinedKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.UndefinedKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps undefinedKeyword
 */
export const undefinedKeyword: UndefinedKeyword = new UndefinedKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "undefined"),
);

/*
 * VoidKeyword
 */

export class VoidKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.VoidKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new VoidKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.VoidKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps voidKeyword
 */
export const voidKeyword: VoidKeyword = new VoidKeyword(ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "void"));

/*
 * NeverKeyword
 */

export class NeverKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.NeverKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new NeverKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.NeverKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps neverKeyword
 */
export const neverKeyword: NeverKeyword = new NeverKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "never"),
);

/*
 * UnknownKeyword
 */

export class UnknownKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.UnknownKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new UnknownKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.UnknownKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps unknownKeyword
 */
export const unknownKeyword: UnknownKeyword = new UnknownKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "unknown"),
);

/*
 * AnyKeyword
 */

export class AnyKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.AnyKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new AnyKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.AnyKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps anyKeyword
 */
export const anyKeyword: AnyKeyword = new AnyKeyword(ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "any"));

/*
 * StringKeyword
 */

export class StringKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.StringKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new StringKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.StringKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps stringKeyword
 */
export const stringKeyword: StringKeyword = new StringKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "string"),
);

/**
 * @@ fluent fncts.schema.AST isStringKeyword
 */
export function isStringKeyword(self: AST): self is StringKeyword {
  self.concrete();
  return self._tag === ASTTag.StringKeyword;
}

/*
 * NumberKeyword
 */

export class NumberKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.NumberKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new NumberKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.NumberKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps numberKeyword
 */
export const numberKeyword: NumberKeyword = new NumberKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "number"),
);

/**
 * @@ fluent fncts.schema.AST isNumberKeyword
 */
export function isNumberKeyword(self: AST): self is NumberKeyword {
  self.concrete();
  return self._tag === ASTTag.NumberKeyword;
}

/*
 * BooleanKeyword
 */

export class BooleanKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.BooleanKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new BooleanKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.BooleanKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps booleanKeyword
 */
export const booleanKeyword: BooleanKeyword = new BooleanKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "boolean"),
);

/**
 * @@ fluent fncts.schema.AST isBooleanKeyword
 */
export function isBooleanKeyword(self: AST): self is BooleanKeyword {
  self.concrete();
  return self._tag === ASTTag.BooleanKeyword;
}

/*
 * BigIntKeyword
 */

export class BigIntKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.BigIntKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new BigIntKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.BigIntKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps bigIntKeyword
 */
export const bigIntKeyword: BigIntKeyword = new BigIntKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "bigint"),
);

/**
 * @@ fluent fncts.schema.AST isBigIntKeyword
 */
export function isBigIntKeyword(self: AST): self is BigIntKeyword {
  self.concrete();
  return self._tag === ASTTag.BigIntKeyword;
}

/*
 * SymbolKeyword
 */

export class SymbolKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.SymbolKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new SymbolKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.SymbolKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps symbolKeyword
 */
export const symbolKeyword: SymbolKeyword = new SymbolKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "symbol"),
);

/**
 * @@ fluent fncts.schema.AST isSymbolKeyword
 */
export function isSymbolKeyword(self: AST): self is SymbolKeyword {
  self.concrete();
  return self._tag === ASTTag.SymbolKeyword;
}

/*
 * ObjectKeyword
 */

export class ObjectKeyword extends AST implements Equatable {
  readonly _tag = ASTTag.ObjectKeyword;
  constructor(readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new ObjectKeyword(newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return hasTag(that, ASTTag.ObjectKeyword) && context.comparator(this.annotations, that.annotations);
  }
}

/**
 * @@ static fncts.schema.ASTOps objectKeyword
 */
export const objectKeyword: ObjectKeyword = new ObjectKeyword(
  ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "object"),
);

/*
 * Enum
 */

export class Enum extends AST implements Equatable {
  readonly _tag = ASTTag.Enum;
  constructor(
    readonly enums: Vector<readonly [string, string | number]>,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new Enum(newProperties.enums ?? this.enums, newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Enum) &&
      this.enums.corresponds(
        that.enums,
        ([leftName, leftValue], [rightName, rightValue]) =>
          context.comparator(leftName, rightName) && context.comparator(leftValue, rightValue),
      ) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createEnum
 */
export function createEnum(
  enums: Vector<readonly [string, string | number]>,
  annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
): Enum {
  return new Enum(enums, annotations);
}

export class TemplateLiteralSpan implements Equatable {
  constructor(
    readonly type: StringKeyword | NumberKeyword,
    readonly literal: string,
  ) {}

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      that instanceof TemplateLiteralSpan &&
      context.comparator(this.type, that.type) &&
      context.comparator(this.literal, that.literal)
    );
  }

  toString() {
    switch (this.type._tag) {
      case ASTTag.StringKeyword:
        return "${string}";
      case ASTTag.NumberKeyword:
        return "${number}";
    }
  }
}

/*
 * TemplateLiteral
 */

export class TemplateLiteral extends AST implements Equatable {
  readonly _tag = ASTTag.TemplateLiteral;
  constructor(
    readonly head: string,
    readonly spans: Vector<TemplateLiteralSpan>,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return createTemplateLiteral(
      newProperties.head ?? this.head,
      newProperties.spans ?? this.spans,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.TemplateLiteral) &&
      context.comparator(this.head, that.head) &&
      context.comparator(this.spans, that.spans) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createTemplateLiteral
 */
export function createTemplateLiteral(
  head: string,
  spans: Vector<TemplateLiteralSpan>,
  annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
): TemplateLiteral | Literal {
  if (spans.isNonEmpty()) {
    return new TemplateLiteral(head, spans, annotations);
  } else {
    return createLiteral(head, annotations);
  }
}

/*
 * Element
 */

export class Element implements Equatable {
  constructor(
    readonly type: AST,
    readonly isOptional: boolean,
  ) {}

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      that instanceof Element &&
      context.comparator(this.type, that.type) &&
      context.comparator(this.isOptional, that.isOptional)
    );
  }

  toString() {
    return String(this.type) + (this.isOptional ? "?" : "");
  }
}

/**
 * @@ static fncts.schema.ASTOps createElement
 */
export function createElement(type: AST, isOptional: boolean): Element {
  return new Element(type, isOptional);
}

/*
 * Tuple
 */

export class Tuple extends AST implements Equatable {
  readonly _tag = ASTTag.Tuple;
  constructor(
    readonly elements: Vector<Element>,
    readonly rest: Maybe<Vector<AST>>,
    readonly isReadonly: boolean,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new Tuple(
      newProperties.elements ?? this.elements,
      newProperties.rest ?? this.rest,
      newProperties.isReadonly ?? this.isReadonly,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Tuple) &&
      context.comparator(this.elements, that.elements) &&
      context.comparator(this.rest, that.rest) &&
      context.comparator(this.isReadonly, that.isReadonly) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createTuple
 */
export function createTuple(
  elements: Vector<Element>,
  rest: Maybe<Vector<AST>>,
  isReadonly: boolean,
  annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
): Tuple {
  return new Tuple(elements, rest, isReadonly, annotations);
}

/**
 * @@ static fncts.schema.ASTOps unknownArray
 */
export const unknownArray = AST.createTuple(Vector.empty(), Just(Vector(AST.unknownKeyword)), true);

/*
 * PropertySignature
 */

export class PropertySignature implements Equatable {
  constructor(
    readonly name: PropertyKey,
    readonly type: AST,
    readonly isOptional: boolean,
    readonly isReadonly: boolean,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {}

  clone(newProperties: Partial<this>): PropertySignature {
    return new PropertySignature(
      newProperties.name ?? this.name,
      newProperties.type ?? this.type,
      newProperties.isOptional ?? this.isOptional,
      newProperties.isReadonly ?? this.isReadonly,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      that instanceof PropertySignature &&
      context.comparator(this.name, that.name) &&
      context.comparator(this.type, that.type) &&
      context.comparator(this.isOptional, that.isOptional) &&
      context.comparator(this.isReadonly, that.isReadonly) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createPropertySignature
 */
export function createPropertySignature(
  name: PropertyKey,
  type: AST,
  isOptional: boolean,
  isReadonly: boolean,
  annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
): PropertySignature {
  return new PropertySignature(name, type, isOptional, isReadonly, annotations);
}

/*
 * IndexSignature
 */

export class IndexSignature implements Equatable {
  constructor(
    readonly parameter: StringKeyword | SymbolKeyword | TemplateLiteral | NumberKeyword | Refinement | Validation,
    readonly type: AST,
    readonly isReadonly: boolean,
  ) {}

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      that instanceof IndexSignature &&
      context.comparator(this.parameter, that.parameter) &&
      context.comparator(this.type, that.type) &&
      context.comparator(this.isReadonly, that.isReadonly)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createIndexSignature
 */
export function createIndexSignature(
  parameter: IndexSignature["parameter"],
  type: AST,
  isReadonly: boolean,
): IndexSignature {
  return new IndexSignature(parameter, type, isReadonly);
}

/*
 * TypeLiteral
 */

export class TypeLiteral extends AST implements Equatable {
  readonly _tag = ASTTag.TypeLiteral;
  readonly propertySignatures: Vector<PropertySignature>;
  readonly indexSignatures: Vector<IndexSignature>;
  constructor(
    propertySignatures: Vector<PropertySignature>,
    indexSignatures: Vector<IndexSignature>,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
    this.propertySignatures = sortByAscendingCardinality(propertySignatures);
    this.indexSignatures    = sortByAscendingCardinality(indexSignatures);
  }

  clone(newProperties: Partial<this>): AST {
    return new TypeLiteral(
      newProperties.propertySignatures ?? this.propertySignatures,
      newProperties.indexSignatures ?? this.indexSignatures,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.TypeLiteral) &&
      context.comparator(this.propertySignatures, that.propertySignatures) &&
      context.comparator(this.indexSignatures, that.indexSignatures) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps isTypeLiteral
 * @@ fluent fncts.schema.AST isTypeLiteral
 */
export function isTypeLiteral(self: AST): self is TypeLiteral {
  self.concrete();
  return self._tag === ASTTag.TypeLiteral;
}

/**
 * @@ static fncts.schema.ASTOps createTypeLiteral
 */
export function createTypeLiteral(
  propertySignatures: Vector<PropertySignature>,
  indexSignatures: Vector<IndexSignature>,
  annotations?: ASTAnnotationMap,
): TypeLiteral {
  return new TypeLiteral(propertySignatures, indexSignatures, annotations);
}

/**
 * @@ static fncts.schema.ASTOps unknownRecord
 */
export const unknownRecord = AST.createTypeLiteral(
  Vector.empty(),
  Vector(
    AST.createIndexSignature(AST.stringKeyword, AST.unknownKeyword, true),
    AST.createIndexSignature(AST.symbolKeyword, AST.unknownKeyword, true),
  ),
);

/*
 * Union
 */

export class Union extends AST implements Equatable {
  readonly _tag = ASTTag.Union;
  constructor(
    readonly types: Vector<AST>,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return createUnion(newProperties.types ?? this.types, newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Union) &&
      context.comparator(this.types, that.types) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ fluent fncts.schema.AST isUnion
 */
export function isUnion(self: AST): self is Union {
  self.concrete();
  return self._tag === ASTTag.Union;
}

/**
 * @@ static fncts.schema.ASTOps createUnion
 */
export function createUnion(candidates: Vector<AST>, annotations: ASTAnnotationMap = ASTAnnotationMap.empty) {
  const types = unify(candidates);
  switch (types.length) {
    case 0:
      return neverKeyword;
    case 1:
      return types.unsafeGet(0)!;
    default:
      return new Union(sortByDescendingWeight(types), annotations);
  }
}

/*
 * Lazy
 */

export class Lazy extends AST implements Equatable {
  readonly _tag = ASTTag.Lazy;
  constructor(
    readonly getAST: () => AST,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new Lazy(newProperties.getAST ?? this.getAST, newProperties.annotations ?? this.annotations);
  }

  [Symbol.equals](that: unknown): boolean {
    return this === that;
  }
}

/**
 * @@ static fncts.schema.ASTOps createLazy
 */
export function createLazy(getAST: () => AST, annotations?: ASTAnnotationMap) {
  return new Lazy(getAST, annotations);
}

/**
 * @@ fluent fncts.schema.AST isLazy
 */
export function isLazy(self: AST): self is Lazy {
  self.concrete();
  return self._tag === ASTTag.Lazy;
}

/*
 * Refinement
 */

export class Refinement extends AST implements Equatable {
  readonly _tag = ASTTag.Refinement;
  constructor(
    readonly from: AST,
    readonly predicate: (input: any) => boolean,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  decode(input: any, options?: ParseOptions): ParseResult<any> {
    return this.predicate(input) ? ParseResult.succeed(input) : ParseResult.fail(ParseError.TypeError(this, input));
  }

  clone(newProperties: Partial<this>): AST {
    return new Refinement(
      newProperties.from ?? this.from,
      newProperties.predicate ?? this.predicate,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Refinement) &&
      context.comparator(this.from, that.from) &&
      context.comparator(this.predicate, that.predicate) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createRefinement
 */
export function createRefinement(
  from: AST,
  predicate: (input: any) => boolean,
  annotations?: ASTAnnotationMap,
): Refinement {
  return new Refinement(from, predicate, annotations);
}

export function isRefinement(self: AST): self is Refinement {
  self.concrete();
  return self._tag === ASTTag.Refinement;
}

export interface ParseOptions {
  readonly isUnexpectedAllowed?: boolean;
  readonly allErrors?: boolean;
}

/*
 * Transform
 */

export class Transform extends AST implements Equatable {
  readonly _tag = ASTTag.Transform;
  constructor(
    readonly from: AST,
    readonly to: AST,
    readonly decode: (input: any, options?: ParseOptions) => ParseResult<any>,
    readonly encode: (input: any, options?: ParseOptions) => ParseResult<any>,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new Transform(
      newProperties.from ?? this.from,
      newProperties.to ?? this.to,
      newProperties.decode ?? this.decode,
      newProperties.encode ?? this.encode,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Transform) &&
      context.comparator(this.from, that.from) &&
      context.comparator(this.to, that.to) &&
      context.comparator(this.decode, that.decode) &&
      context.comparator(this.encode, that.encode) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createTransform
 */
export function createTransform(
  from: AST,
  to: AST,
  decode: (input: any, options?: ParseOptions) => ParseResult<any>,
  encode: (input: any, options?: ParseOptions) => ParseResult<any>,
  annotations?: ASTAnnotationMap,
): Transform {
  return new Transform(from, getTo(to), decode, encode, annotations);
}

/*
 * Validation
 */

export class Validation extends AST implements Equatable {
  readonly _tag = ASTTag.Validation;
  constructor(
    readonly from: AST,
    readonly validation: Vector<ValidationType<any, string>>,
    readonly annotations: ASTAnnotationMap = ASTAnnotationMap.empty,
  ) {
    super();
  }

  clone(newProperties: Partial<this>): AST {
    return new Validation(
      newProperties.from ?? this.from,
      newProperties.validation ?? this.validation,
      newProperties.annotations ?? this.annotations,
    );
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      hasTag(that, ASTTag.Validation) &&
      context.comparator(this.from, that.from) &&
      context.comparator(this.validation, that.validation) &&
      context.comparator(this.annotations, that.annotations)
    );
  }
}

/**
 * @@ static fncts.schema.ASTOps createValidation
 */
export function createValidation(
  from: AST,
  validation: Vector<ValidationType<any, string>>,
  annotations?: ASTAnnotationMap,
): Validation {
  return new Validation(from, validation, annotations);
}

/**
 * @@ tailRec
 */
export function getCardinality(ast: AST): number {
  ast.concrete();
  switch (ast._tag) {
    case ASTTag.NeverKeyword:
      return 0;
    case ASTTag.Literal:
    case ASTTag.UndefinedKeyword:
    case ASTTag.VoidKeyword:
    case ASTTag.UniqueSymbol:
      return 1;
    case ASTTag.BooleanKeyword:
      return 2;
    case ASTTag.StringKeyword:
    case ASTTag.NumberKeyword:
    case ASTTag.BigIntKeyword:
    case ASTTag.SymbolKeyword:
      return 3;
    case ASTTag.ObjectKeyword:
      return 5;
    case ASTTag.UnknownKeyword:
    case ASTTag.AnyKeyword:
      return 6;
    case ASTTag.Refinement:
    case ASTTag.Validation:
      return getCardinality(ast.from);
    case ASTTag.Transform:
      return getCardinality(ast.to);
    default:
      return 4;
  }
}

function sortByAscendingCardinality<A extends { readonly type: AST }>(types: Vector<A>): Vector<A> {
  return types.sort(Number.Ord.contramap(({ type }) => getCardinality(type)));
}

export type Weight = readonly [number, number, number];

const OrdWeight = Ord.tuple(Number.Ord, Number.Ord, Number.Ord);

const maxWeight = Ord.max(OrdWeight);

function maxWeightAll(weights: Iterable<Weight>): Weight {
  return weights.foldLeft(emptyWeight, (b, a) => maxWeight(b)(a));
}

const emptyWeight: Weight = [0, 0, 0];

export function getWeight(ast: AST): Weight {
  ast.concrete();
  switch (ast._tag) {
    case ASTTag.Declaration:
      return ast.annotations.get(ASTAnnotation.Surrogate).match(
        () => [6, 0, 0],
        (ast) => {
          const [_, y, z] = getWeight(ast);
          return [6, y, z];
        },
      );
    case ASTTag.Tuple:
      return [
        2,
        ast.elements.length,
        ast.rest.match(
          () => 0,
          (rest) => rest.length,
        ),
      ];
    case ASTTag.TypeLiteral: {
      const y = ast.propertySignatures.length;
      const z = ast.indexSignatures.length;
      return y + z === 0 ? [-4, 0, 0] : [4, y, z];
    }
    case ASTTag.Union:
      return maxWeightAll(ast.types.map(getWeight));
    case ASTTag.Lazy:
      return [8, 0, 0];
    case ASTTag.Refinement:
    case ASTTag.Validation:
      const [x, y, z] = getWeight(ast.from);
      return [x + 1, y, z];
    case ASTTag.Transform:
      return getWeight(ast.from);
    case ASTTag.ObjectKeyword:
      return [-2, 0, 0];
    case ASTTag.UnknownKeyword:
    case ASTTag.AnyKeyword:
      return [-4, 0, 0];
    default:
      return emptyWeight;
  }
}

function sortByDescendingWeight(types: Vector<AST>): Vector<AST> {
  return types.sort(OrdWeight.contramap(getWeight));
}

function unify(candidates: Vector<AST>): Vector<AST> {
  let out = candidates.flatMap((ast) => {
    concrete(ast);
    switch (ast._tag) {
      case ASTTag.NeverKeyword:
        return Vector.empty<AST>();
      case ASTTag.Union:
        return ast.types;
      default:
        return Vector(ast);
    }
  });
  if (out.some(isStringKeyword)) {
    out = out.filter((m) => !(m.isLiteral() && typeof m.literal === "string"));
  }
  if (out.some(isNumberKeyword)) {
    out = out.filter((m) => !(m.isLiteral() && typeof m.literal === "number"));
  }
  if (out.some(isSymbolKeyword)) {
    out = out.filter((m) => !m.isUniqueSymbol());
  }
  return out;
}

/**
 * @@ pipeable fncts.schema.AST combineAnnotations
 */
export function combineAnnotations(annotations: ASTAnnotationMap) {
  return (self: AST): AST => {
    return self.clone({ annotations: self.annotations.combine(annotations) });
  };
}

/**
 * @@ pipeable fncts.schema.AST setAnnotation
 */
export function setAnnotation<A>(annotation: ASTAnnotation<A>, value: A) {
  return (self: AST): AST => {
    return self.clone({ annotations: self.annotations.annotate(annotation, value) });
  };
}

/**
 * @@ pipeable fncts.schema.AST appendRestElement
 */
export function appendRestElement(restElement: AST) {
  return (self: Tuple): Tuple => {
    if (self.rest.isJust()) {
      throw new Error("A rest element cannot follow another rest element. ts(1265)");
    }
    return createTuple(self.elements, Just(Vector(restElement)), self.isReadonly, self.annotations);
  };
}

/**
 * @@ pipeable fncts.schema.AST appendElement
 */
export function appendElement(element: Element) {
  return (self: Tuple): Tuple => {
    if (self.elements.some((e) => e.isOptional) && !element.isOptional) {
      throw new Error("A required element cannot follow an optional element. ts(1257)");
    }
    return self.rest.match(
      () => createTuple(self.elements.append(element), Nothing(), self.isReadonly, self.annotations),
      (rest) => {
        if (element.isOptional) {
          throw new Error("A required element cannot follow an optional element. ts(1257)");
        }
        return createTuple(self.elements, Just(rest.append(element.type)), self.isReadonly, self.annotations);
      },
    );
  };
}

export function getParameter(
  x: IndexSignature["parameter"],
): StringKeyword | NumberKeyword | SymbolKeyword | TemplateLiteral {
  return x._tag === ASTTag.Refinement || x._tag === ASTTag.Validation ? getParameter(x.from as any) : x;
}

/**
 * @@ getter fncts.schema.AST getPropertySignatures
 */
export function getPropertySignatures(self: AST): Vector<PropertySignature> {
  self.concrete();
  switch (self._tag) {
    case ASTTag.Declaration:
      return self.annotations.get(ASTAnnotation.Surrogate).match(
        () => Vector.empty(),
        (surrogate) => getPropertySignatures(surrogate),
      );
    case ASTTag.Tuple:
      return self.elements.mapWithIndex((i, element) =>
        createPropertySignature(i, element.type, element.isOptional, self.isReadonly),
      );
    case ASTTag.Union: {
      const propertySignatures = self.types.map(getPropertySignatures);
      return propertySignatures[0]!.filterMap(({ name }) => {
        if (propertySignatures.every((ps) => ps.some((p) => p.name === name))) {
          const members = propertySignatures.flatMap((ps) => ps.filter((p) => p.name === name));
          return Just(
            createPropertySignature(
              name,
              createUnion(members.map((p) => p.type)),
              members.some((p) => p.isOptional),
              members.some((p) => p.isReadonly),
            ),
          );
        }
        return Nothing();
      });
    }
    case ASTTag.TypeLiteral:
      return self.propertySignatures;
    case ASTTag.Lazy:
      return getPropertySignatures(self.getAST());
    case ASTTag.Refinement:
    case ASTTag.Validation:
      return getPropertySignatures(self.from);
    case ASTTag.Transform:
      return getPropertySignatures(self.to);
    default:
      return Vector.empty();
  }
}

/**
 * @@ getter fncts.schema.AST keysof
 */
export function keysOf(ast: AST): Vector<AST> {
  ast.concrete();
  switch (ast._tag) {
    case ASTTag.Declaration:
      return ast.annotations.get(ASTAnnotation.Surrogate).match(
        () => Vector.empty(),
        (surrogate) => keysOf(surrogate),
      );
    case ASTTag.NeverKeyword:
    case ASTTag.AnyKeyword:
      return Vector(stringKeyword, numberKeyword, symbolKeyword);
    case ASTTag.StringKeyword:
      return Vector(createLiteral("length"));
    case ASTTag.TypeLiteral:
      return ast.propertySignatures
        .map((p) => (typeof p.name === "symbol" ? createUniqueSymbol(p.name) : createLiteral(p.name)))
        .concat(ast.indexSignatures.map((is) => getParameter(is.parameter)));
    case ASTTag.Union:
      return getPropertySignatures(ast).map((p) =>
        typeof p.name === "symbol" ? createUniqueSymbol(p.name) : createLiteral(p.name),
      );
    case ASTTag.Lazy:
      return keysOf(ast.getAST());
    case ASTTag.Refinement:
    case ASTTag.Validation:
      return keysOf(ast.from);
    case ASTTag.Transform:
      return keysOf(ast.to);
    default:
      return Vector.empty();
  }
}

/**
 * @@ getter fncts.schema.AST keyof
 */
export function keyof(self: AST): AST {
  return AST.createUnion(self.keysof);
}

/**
 * @@ static fncts.schema.ASTOps createRecord
 */
export function createRecord(key: AST, value: AST, isReadonly: boolean): TypeLiteral {
  const propertySignatures: MutableVector<PropertySignature> = Vector.emptyPushable();
  const indexSignatures: MutableVector<IndexSignature>       = Vector.emptyPushable();

  function go(key: AST, wrappers: ReadonlyArray<Refinement | Validation> = []): void {
    key.concrete();
    switch (key._tag) {
      case ASTTag.NeverKeyword:
        break;
      case ASTTag.StringKeyword:
      case ASTTag.SymbolKeyword:
      case ASTTag.TemplateLiteral: {
        let parameter: IndexSignature["parameter"] = key;
        for (let i = wrappers.length - 1; i >= 0; i--) {
          const wrapper = wrappers[i]!;
          if (parameter === wrapper.from) {
            parameter = wrapper;
          } else if (wrapper._tag === ASTTag.Refinement) {
            parameter = createRefinement(parameter, wrapper.predicate, wrapper.annotations);
          } else {
            parameter = createValidation(parameter, wrapper.validation, wrapper.annotations);
          }
        }
        indexSignatures.push(createIndexSignature(parameter, value, isReadonly));
        break;
      }
      case ASTTag.Refinement:
      case ASTTag.Validation:
        go(key.from, [...wrappers, key]);
        break;
      case ASTTag.Literal:
      case ASTTag.UniqueSymbol:
        if (wrappers.length > 0) {
          throw new Error(`createRecord: Unsupported key\n${show(key)}`);
        }
        if (key._tag === ASTTag.UniqueSymbol) {
          propertySignatures.push(createPropertySignature(key.symbol, value, false, isReadonly));
        } else if (typeof key.literal === "string" || typeof key.literal === "number") {
          propertySignatures.push(createPropertySignature(key.literal, value, false, isReadonly));
        }
        break;
      case ASTTag.Union:
        key.types.forEach((type) => go(type, wrappers));
        break;
      default:
        throw new Error(`createRecord: Unsupported key\n${show(key)}`);
    }
  }
  go(key);
  return createTypeLiteral(propertySignatures, indexSignatures);
}

/**
 * @@ pipeable fncts.schema.AST pick
 */
export function pick(keys: Vector<PropertyKey>) {
  return (self: AST): TypeLiteral => {
    return createTypeLiteral(
      self.getPropertySignatures.filter((ps) => keys.includes(ps.name)),
      Vector.empty(),
    );
  };
}

/**
 * @@ pipeable fncts.schema.AST omit
 */
export function omit(keys: Vector<PropertyKey>) {
  return (self: AST): TypeLiteral => {
    return createTypeLiteral(
      self.getPropertySignatures.filter((ps) => !keys.includes(ps.name)),
      Vector.empty(),
    );
  };
}

/**
 * @@ getter fncts.schema.AST partial
 */
export function partial(self: AST): AST {
  self.concrete();
  switch (self._tag) {
    case ASTTag.Tuple:
      return createTuple(
        self.elements.map((e) => createElement(e.type, true)),
        self.rest.map((rest) => Vector(createUnion(rest.append(undefinedKeyword)))),
        self.isReadonly,
      );
    case ASTTag.TypeLiteral:
      return createTypeLiteral(
        self.propertySignatures.map((f) => createPropertySignature(f.name, f.type, true, f.isReadonly, f.annotations)),
        self.indexSignatures,
      );
    case ASTTag.Union:
      return createUnion(self.types.map(partial));
    case ASTTag.Lazy:
      return createLazy(() => partial(self.getAST()));
    case ASTTag.Refinement:
    case ASTTag.Validation:
      return partial(self.from);
    case ASTTag.Transform:
      return partial(self.to);
    default:
      return self;
  }
}

/**
 * @@ static fncts.schema.AST createKey
 */
export function createKey(key: PropertyKey): AST {
  return typeof key === "symbol" ? AST.createUniqueSymbol(key) : AST.createLiteral(key);
}

/**
 * @@ getter fncts.schema.AST getFrom
 */
export function getFrom(ast: AST): AST {
  ast.concrete();
  switch (ast._tag) {
    case ASTTag.Declaration: {
      const surrogate = ast.annotations.get(ASTAnnotation.Surrogate);
      if (surrogate.isJust()) {
        return getFrom(surrogate.value);
      }
      return AST.createDeclaration(ast.typeParameters.map(getFrom), ast.decode, ast.encode, ast.annotations);
    }
    case ASTTag.Tuple:
      return AST.createTuple(
        ast.elements.map((element) => AST.createElement(getFrom(element.type), element.isOptional)),
        ast.rest.map((restElement) => restElement.map(getFrom)),
        ast.isReadonly,
        ast.annotations,
      );
    case ASTTag.TypeLiteral:
      return AST.createTypeLiteral(
        ast.propertySignatures.map((ps) =>
          AST.createPropertySignature(ps.name, getFrom(ps.type), ps.isOptional, ps.isReadonly, ps.annotations),
        ),
        ast.indexSignatures.map((is) => AST.createIndexSignature(is.parameter, getFrom(is.type), is.isReadonly)),
        ast.annotations,
      );
    case ASTTag.Union:
      return AST.createUnion(ast.types.map(getFrom), ast.annotations);
    case ASTTag.Lazy:
      return AST.createLazy(() => getFrom(ast.getAST()), ast.annotations);
    case ASTTag.Refinement:
    case ASTTag.Validation:
    case ASTTag.Transform:
      return getFrom(ast.from);
  }
  return ast;
}

/**
 * @@ getter fncts.schema.AST getTo
 */
export function getTo(ast: AST): AST {
  ast.concrete();
  switch (ast._tag) {
    case ASTTag.Declaration: {
      const surrogate = ast.annotations.get(ASTAnnotation.Surrogate);
      if (surrogate.isJust()) {
        return getTo(surrogate.value);
      }
      return AST.createDeclaration(ast.typeParameters.map(getTo), ast.decode, ast.encode, ast.annotations);
    }
    case ASTTag.Tuple:
      return AST.createTuple(
        ast.elements.map((element) => AST.createElement(getTo(element.type), element.isOptional)),
        ast.rest.map((restElement) => restElement.map(getTo)),
        ast.isReadonly,
        ast.annotations,
      );
    case ASTTag.TypeLiteral:
      return AST.createTypeLiteral(
        ast.propertySignatures.map((ps) =>
          AST.createPropertySignature(ps.name, getTo(ps.type), ps.isOptional, ps.isReadonly, ps.annotations),
        ),
        ast.indexSignatures.map((is) => AST.createIndexSignature(is.parameter, getTo(is.type), is.isReadonly)),
        ast.annotations,
      );
    case ASTTag.Union:
      return AST.createUnion(ast.types.map(getTo), ast.annotations);
    case ASTTag.Lazy:
      return AST.createLazy(() => getTo(ast.getAST()), ast.annotations);
    case ASTTag.Refinement:
      return AST.createRefinement(getTo(ast.from), ast.predicate, ast.annotations);
    case ASTTag.Validation:
      return AST.createValidation(getTo(ast.from), ast.validation, ast.annotations);
    case ASTTag.Transform:
      return getTo(ast.to);
  }
  return ast;
}

/**
 * @@ static fncts.schema.AST getCompiler
 */
export function getCompiler<A>(match: AST.Match<A>): AST.Compiler<A> {
  const compile: AST.Compiler<A> = memoize((ast: AST) => {
    ast.concrete();
    return match[ast._tag](ast as any, compile);
  });
  return compile;
}

export function getLiterals(ast: AST, isDecoding: boolean): ReadonlyArray<[PropertyKey, Literal]> {
  ast.concrete();
  switch (ast._tag) {
    case ASTTag.Declaration: {
      const surrogate = ast.annotations.get(ASTAnnotation.Surrogate);
      if (surrogate.isJust()) {
        return getLiterals(surrogate.value, isDecoding);
      }
      break;
    }
    case ASTTag.TypeLiteral: {
      const out: Array<[PropertyKey, Literal]> = [];
      for (let i = 0; i < ast.propertySignatures.length; i++) {
        const propertySignature = ast.propertySignatures[i]!;
        if (propertySignature.type.isLiteral() && !propertySignature.isOptional) {
          out.push([propertySignature.name, propertySignature.type]);
        }
      }
      return out;
    }
    case ASTTag.Refinement:
    case ASTTag.Validation:
      return getLiterals(ast.from, isDecoding);
    case ASTTag.Transform:
      return getLiterals(isDecoding ? ast.from : ast.to, isDecoding);
  }
  return [];
}

export function getSearchTree(
  members: Vector<AST>,
  isDecoding: boolean,
): {
  keys: {
    readonly [key: PropertyKey]: {
      buckets: { [literal: string]: ReadonlyArray<AST> };
      literals: ReadonlyArray<Literal>;
      ast: AST;
    };
  };
  otherwise: ReadonlyArray<AST>;
} {
  const keys: {
    [key: PropertyKey]: {
      buckets: { [literal: string]: Array<AST> };
      literals: Array<Literal>;
      ast: AST;
    };
  } = {};
  const otherwise: Array<AST> = [];
  for (let i = 0; i < members.length; i++) {
    const member = members[i]!;
    const tags   = getLiterals(member, isDecoding);
    if (tags.length > 0) {
      for (let j = 0; j < tags.length; j++) {
        const [key, literal] = tags[j]!;
        const hash           = String(literal.literal);
        keys[key]!         ||= { buckets: {}, ast: AST.neverKeyword, literals: [] };
        const buckets        = keys[key]!.buckets;
        if (Object.prototype.hasOwnProperty.call(buckets, hash)) {
          if (j < tags.length - 1) {
            continue;
          }
          buckets[hash]!.push(member);
          keys[key]!.ast = AST.createUnion(Vector(keys[key]!.ast, literal));
          keys[key]!.literals.push(literal);
        } else {
          buckets[hash]! = [member];
          keys[key]!.ast = AST.createUnion(Vector(keys[key]!.ast, literal));
          keys[key]!.literals.push(literal);
          break;
        }
      }
    } else {
      otherwise.push(member);
    }
  }
  return { keys, otherwise };
}

/**
 * @@ pipeable fncts.schema.AST getFormattedExpected
 */
export function getFormattedExpected(verbose: boolean = false) {
  return (self: AST): Maybe<string> => {
    if (verbose) {
      const description = self.annotations
        .get(ASTAnnotation.Description)
        .orElse(self.annotations.get(ASTAnnotation.Title));
      return self.annotations.get(ASTAnnotation.Identifier).match(
        () => description,
        (identifier) =>
          description.match(
            () => Just(identifier),
            (description) => Just(`${identifier} (${description})`),
          ),
      );
    } else {
      return self.annotations
        .get(ASTAnnotation.Identifier)
        .orElse(self.annotations.get(ASTAnnotation.Title))
        .orElse(self.annotations.get(ASTAnnotation.Description));
    }
  };
}
