/**
 * @@ type fncts.io.Managed.Finalizer
 */
export interface Finalizer extends Newtype<
  {
    readonly Finalizer: unique symbol;
  },
  (exit: Exit<any, any>) => IO<never, never, any>
> {}

/**
 * @@ type fncts.io.Managed.FinalizerOps
 */
export interface FinalizerOps extends Newtype.Iso<Finalizer> {}

export const Finalizer: FinalizerOps = Newtype<Finalizer>();

/**
 * @@ static fncts.io.Managed.FinalizerOps noop
 */
export const noop: Finalizer = Finalizer.get(() => IO.unit);
