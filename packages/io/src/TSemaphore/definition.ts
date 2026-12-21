/**
 * @@ type fncts.io.TSemaphore
 */
export interface TSemaphore extends Newtype<
  {
    readonly TSemaphore: unique symbol;
  },
  TRef<number>
> {}

/**
 * @@ type fncts.io.TSemaphoreOps
 */
export interface TSemaphoreOps extends NewtypeIso<TSemaphore> {}

export const TSemaphore: TSemaphoreOps = Newtype<TSemaphore>();
