/**
 * @@ type fncts.Const
 * @@ companion fncts.ConstOps
 */
export class Const<E, A> {
  readonly _E!: () => E;
  readonly _A!: () => A;
  constructor(readonly getConst: E) {}
}
