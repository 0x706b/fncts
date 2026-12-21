/**
 * @@ type fncts.Identity
 */
export interface Identity<A> extends Newtype<"Identity", A> {}

/**
 * @@ type fncts.IdentityOps
 */
export interface IdentityOps extends NewtypeIso1<Identity> {}

export const Identity: IdentityOps = Newtype.iso1<Identity>();
