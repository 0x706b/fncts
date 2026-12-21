/**
 * @@ type fncts.io.FiberRefs
 */
export interface FiberRefs extends Newtype<
  { readonly FiberRefs: unique symbol },
  HashMap<FiberRef<any>, Cons<readonly [FiberId.Runtime, unknown]>>
> {}

/**
 * @@ type fncts.io.FiberRefsOps
 */
export interface FiberRefsOps extends NewtypeIso<FiberRefs> {}

export const FiberRefs: FiberRefsOps = Newtype<FiberRefs>();
