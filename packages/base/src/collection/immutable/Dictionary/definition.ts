/**
 * @@ type fncts.Dictionary
 */
export interface Dictionary<A> extends Newtype<
  {
    readonly Dictionary: unique symbol;
  },
  Readonly<Record<string, A>>
> {}

/**
 * @@ type fncts.DictionaryOps
 */
export interface DictionaryOps extends NewtypeIso1<Dictionary> {}

export const Dictionary: DictionaryOps = Newtype.iso1<Dictionary>();
