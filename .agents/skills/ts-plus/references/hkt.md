# Higher-Kinded Types (HKT)

Enable native higher-kinded types in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "experimentalHigherKindedTypes": true
  }
}
```

The syntax uses ordinary TypeScript type-reference nodes, but standard TypeScript does not implement its HKT semantics. Both the compiler and any consumer that reads emitted `.d.ts` files with HKT forms need this fork with `experimentalHigherKindedTypes: true`.

In type variance, a covariant slot lets outputs widen (for example, `1` to `number`). A contravariant slot lets inputs narrow (for example, `number` to `1`). An invariant slot allows neither change. A bivariant slot allows both.

| Source form | Meaning |
| --- | --- |
| `F extends Kind<_>` | Constructor parameter with one unconstrained, invariant slot. |
| `F extends Kind<string, number>` | Constructor parameter with two bounded slots. |
| `F extends Kind<Out<_>>` | Constructor parameter with one covariant slot. |
| `F extends Kind<In<_>>` | Constructor parameter with one contravariant slot. |
| `F extends Kind<InOut<_>>` | Explicit invariant slot (equivalent to `Kind<_>`). |
| `Functor<Array>` | Bare generic type passed as a constructor argument. |
| `Either<string, _>` | Partial constructor with a fixed first argument and one open slot. |
| `F<E, _>` | Partial constructor whose target is another constructor parameter. |
| `Either<Forall, _>` | Partial constructor with a quantified first argument and one open slot. |
| `F<A>` | Deferred application of a constructor parameter. |

Bare and partial constructors work as explicit type arguments, defaults, and inferred arguments. Fixed arguments can themselves be constructors (nested fixed constructors), as in `EitherT<Either<number, _>, string, _>`.

## Walkthrough: `Box`, `Functor`, and `Either`

```ts
interface Box<A> {
  readonly value: A;
}

interface Functor<F extends Kind<_>> {
  map<A, B>(fa: F<A>, f: (a: A) => B): F<B>;
}

declare const boxFunctor: Functor<Box>;
const mappedBox = boxFunctor.map({ value: 42 }, n => String(n)); // Box<string>
```

When the compiler instantiates `Functor<Box>`, the deferred applications `F<A>` and `F<B>` reduce to `Box<A>` and `Box<B>`. Ordinary call inference then selects `A = number` and `B = string`.

Partial constructors work the same way and keep placeholder positions:

```ts
interface Either<E, A> {
  readonly error: E;
  readonly value: A;
}

declare const eitherFunctor: Functor<Either<string, _>>;
const mappedEither = eitherFunctor.map({ error: "", value: 42 }, n => String(n)); // Either<string, string>
```

Here, `Either<string, _>` fixes the first slot to `string` and leaves the second slot open. Applying it to `number` produces `Either<string, number>`. Note that `Either<string, _>` and `Either<_, string>` have the same open arity (`1`) but different layouts.

## Contextual Recognition and Shadowing

`Kind`, `Out`, `In`, `InOut`, `Forall`, and `_` are not reserved keywords. The compiler identifies them from context inside ordinary type-reference nodes:

- `Kind<...>` acts as a kind constraint when HKT is enabled and the reference is bare with at least one argument. If a type named `Kind` resolves in scope, or if it is qualified like `ns.Kind<_>`, it keeps its normal meaning.
- `Out<C>`, `In<C>`, and `InOut<C>` wrap a slot bound `C` when the wrapper name does not resolve as a type in scope. Without a wrapper, the slot is invariant.
- `Forall` acts as a quantified marker in constructor-argument position only when it is bare, unshadowed by a type named `Forall`, and has zero type arguments.
- `_` acts as an open placeholder slot in constructor-argument and `Kind<...>` contexts without name resolution. Outside constructor mode, a type named `_` behaves normally.

## `Forall` Quantified Slots

`Forall` is different from `_`, `any`, and `unknown`:

- `_` is an open slot that later constructor application fills, so it adds to open arity.
- `Forall` creates a fresh quantified type parameter that does not add to open arity. The compiler can lift it into generic member signatures.

### Member Lifting and Parameter Renaming

When a partial constructor contains `Forall` and instantiates a generic interface, the compiler lifts the quantified parameter. Every call or construct signature that references that parameter gets it at the front of its generic parameter list:

```ts
interface Either<E, A> {
  readonly error: E;
  readonly value: A;
}

interface Runner<F extends Kind<_>> {
  run<E>(input: F<E>): E;
}

declare const runner: Runner<Either<Forall, _>>;
const run = runner.run;
// Type: <E, E_1>(input: Either<E, E_1>) => E_1
```

The lifted parameter takes the name `E`. The compiler renames the method's original parameter to `E_1` to prevent a display collision. They remain distinct parameters regardless of their source names.

### Specialization and Data Boundaries

Follow these rules for `Forall`:

- A quantified source slot can specialize to a concrete target type within its declared bound, except in identity comparisons.
- The reverse is not true: a fixed constructor does not become universally quantified.
- The compiler rejects a bound that still depends on an open or quantified slot.
- The compiler rejects data access (`cell.value`), object spread or rest copying, and resolved type lookups that expose an unbound `Forall` parameter.
- Calling a generic method that binds the parameter (such as `cell.get<string>()`) and reading unrelated properties still work.

## Variance and Covariant Union Unification

Kind satisfaction and deferred-application compatibility are distinct rules:

- `Kind<_>` sets no variance restriction on a concrete constructor argument. Its invariant default restricts deferred applications `F<A>`, so `F<1>` is not assignable to `F<number>`.
- `Out<_>` and `In<_>` make sure that a concrete constructor's measured or declared variance satisfies covariance or contravariance. Bivariant and independent concrete slots satisfy either direction. Forwarding another constructor parameter requires a matching declared direction.
- On newly constructed, reduced, unaliased unions, `F<A> | F<B>` can unify into `F<A | B>` when all members share the same target and arity and every slot is covariant. For multi-slot constructors, each slot combines separately. Invariant, contravariant, and mixed-variance kinds do not unify through this path.

## User-Facing Limitations

| Limitation | Behavior |
| --- | --- |
| Feature flag off | Without `experimentalHigherKindedTypes: true`, the compiler treats these forms as ordinary TypeScript types. |
| Legacy `F<_>` syntax | The compiler rejects `F<_>` in a type parameter declaration. Use `F extends Kind<_>`. |
| No inline type lambdas | Constructor targets must be named classes, interfaces, type aliases, constructor parameters, or non-`typeof` import types. |
| Full partial layout required | Explicit partial arguments must match the target's full parameter count and include at least one `_`. The compiler does not fill trailing defaults automatically. |
| No higher-order kinds | `Kind<Kind<_>>` is unsupported. Neither `_` nor `Forall` can occupy a constructor-valued parameter slot. |
| Dependent bounds | Fixed arguments can satisfy dependent constraints. The compiler rejects remaining dependencies on open or quantified slots. |
| Trailing-slot inference fallback | When inferring a partial constructor from a value alone without stronger constructor evidence, the fallback leaves trailing slots open instead of searching all placeholder positions. |
| No bare `F` value type | You cannot use a constructor parameter `F extends Kind<_>` as an ordinary value type. Apply it (`F<A>`) or pass it to another constructor parameter. |
| Quantified data boundaries | Unbound `Forall` parameters cannot escape through data property reads or writes, spread or rest copies, resolved type lookups, or unsafe specialization. |

For compiler internals, inference replay details, and regression test suites, read [tsplus/docs/tsplus/higher-kinded-types.md](../../../../tsplus/docs/tsplus/higher-kinded-types.md).
