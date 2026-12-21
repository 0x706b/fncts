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
export interface StructOps extends NewtypeIso1<Struct> {}

export const Struct: StructOps = Newtype.iso1<Struct>();

export {};
