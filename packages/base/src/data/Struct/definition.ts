interface StructN extends HKT {
  type: Struct<this["A"]>;
}

/**
 * @@ type fncts.Struct
 */
export interface Struct<A> extends Newtype<
  {
    readonly Struct: unique symbol;
  },
  A
> {}

/**
 * @@ type fncts.StructOps
 */
export interface StructOps extends NewtypeIso<StructN> {}

export const Struct: StructOps = Newtype<StructN>();

export {};
