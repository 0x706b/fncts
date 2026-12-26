# Derivation, Evidence, and `Lazy<A>`

Evidence is a value that supplies behavior for a type, such as a `Show<number>` value that formats a number as text. Derivation finds or builds a value from its type at compile time.

| Form | Effect |
| --- | --- |
| `Derive<T>()` | Requests a derived value of type `T`. |
| `Derive<T>("explain")` | Reports how the compiler derives `T` as a compiler error, even when derivation succeeds. |
| `@@ implicit` | Registers an exported variable as evidence. With `experimentalHigherKindedTypes: true`, it also registers zero-required-parameter top-level generic factory functions for constructor-argument targets. |
| `@@ implicit local` | Registers a local variable as evidence within its scope. |
| `@@ derive nominal` | Matches evidence by class or interface name rather than by property shape. |
| `@@ derive Target<actions> priority [no-recursion]` | Registers an exported derivation rule for `Target`. Lower priority numbers run first. |
| `@@ derive Target[ArgTag]<actions> priority [no-recursion]` | Registers an exported derivation rule restricted to arguments that carry `ArgTag`. |
| `@@ derive Target lazy` | Registers a rule that supplies a fixed-point callback for cyclic or recursive derivation. |
| `/** @@ auto */` | Marks a parameter that the compiler fills with derivation when the caller omits the argument. |

## Evidence Providers

The compiler gathers evidence from four sources.

1. Exported `@@ implicit` variables supply evidence across the project:
   ```ts
   /** @@ type demo/Show */
   export interface Show<A> {
     readonly show: (value: A) => string;
   }

   /** @@ implicit */
   export const showNumber: Show<number> = {
     show: value => String(value),
   };
   ```

2. When `experimentalHigherKindedTypes: true` in `compilerOptions`, top-level generic `@@ implicit` factory functions supply evidence (`parser/tsplus.go` and `tsplus_derivation.go`). The requested type must contain a constructor argument. The factory must be a top-level generic `function` declaration with zero required parameters. It cannot have `@@ auto` parameters, a non-`void` `this` parameter, or a rest parameter that rejects `[]`:
   ```ts
   /** @@ type demo/Either
    * @@ derive nominal
    */
   export interface Either<E, A> {
     readonly error?: E;
     readonly value: A;
   }

   /** @@ derive nominal */
   export interface Monad<F extends Kind<_>> {
     readonly map: <A, B>(fa: F<A>, f: (value: A) => B) => F<B>;
   }

   /** @@ implicit */
   export function makeEitherMonad<E>(): Monad<Either<E, _>> {
     return {
       map: (fa, f) => (fa.error !== undefined ? { error: fa.error, value: undefined as never } : { value: f(fa.value) }),
     };
   }

   const eitherMonad = Derive<Monad<Either<string, _>>>();
   ```

3. Local `@@ implicit local` variables supply evidence within their scope:
   ```ts
   export function formatWithCustom(value: number): string {
     /** @@ implicit local */
     const customShow: Show<number> = { show: n => `#${n}` };
     return Derive<Show<number>>().show(value);
   }
   ```

4. Function parameters in scope supply evidence without an `@@ implicit` annotation:
   ```ts
   export function print<A>(value: A, showA: Show<A>): string {
     return Derive<Show<A>>().show(value);
   }
   ```

## Auto Parameters (`@@ auto`)

Annotate a parameter with `/** @@ auto */` so that the compiler derives it when the caller omits the argument:

```ts
export function display<A>(value: A, /** @@ auto */ showA: Show<A>): string {
  return showA.show(value);
}

display(42); // Uses derived Show<number>.
display(42, { show: n => `value=${n}` }); // Explicit argument takes precedence.
```

Follow these rules for `@@ auto`:

- Put auto parameters after ordinary parameters.
- The compiler selects a call signature and infers its type arguments before it runs derivation.
- If derivation fails after the compiler selects a signature, the compiler does not retry another overload.
- An explicit argument always takes precedence over derivation.

## Derivation Rules (`@@ derive`)

Use `@@ derive nominal` on a class or interface to match evidence by declaration name instead of property shape.

For rule-based derivation, register an exported function that receives its evidence in a rest parameter with a tuple type:

```ts
/** @@ derive demo/Show<[]> 0 */
export function showTuple<A extends readonly unknown[]>(
  ...shows: { [K in keyof A]: Show<A[K]> }
): Show<A> {
  return {
    show: tuple => `[${tuple.map((item, i) => shows[i].show(item)).join(", ")}]`,
  };
}
```

Follow these rule key limits:

- `@@ derive Target<actions> priority [no-recursion]` matches any argument for `Target`.
- `@@ derive Target[ArgTag]<actions> priority [no-recursion]` matches only when the target's type argument carries `ArgTag`. You can also use `_` as a wildcard slot, including on single-argument targets such as `Target[_]<_>`.
- Add `no-recursion` after the priority to forbid cycles through that rule.
- Declarations annotated with `@@ implicit` cannot also register as `@@ derive` rules.

### Rule Actions

Each action inside `<...>` specifies what evidence to derive for the corresponding type argument:

| Action | Meaning |
| --- | --- |
| `_` | Uses the original type as it is. |
| `[]` | Requires a tuple type and derives evidence for its elements. |
| `|` | Derives a tuple of evidence for the members of a union. |
| `&` | Derives a tuple of evidence for the members of an intersection. |
| `index` | Matches a type with one or more index signatures and passes a tuple of `{ key: K; value: V }` entries. |

The `index` action keeps each key type, including template literal key types. It does not match types without index signatures. Rules that use `index` still require evidence for the key and value types. Without a matching provider or rule, built-in object derivation rejects types with index signatures.

### Rule Priority

Lower priority numbers run first. Unlike extension priorities in `parser/tsplus.go`, `tsPlusRulePriority` in `tsplus_derivation.go` does not clamp negative rule priorities at `0`. Missing or invalid priorities become `NaN` and compare as equal ties (this includes `Infinity - Infinity`).

### Recursive and Cyclic Rules (`lazy`)

Use `@@ derive Target lazy` to supply a fixed-point callback `(self: Target<A>) => Target<A>` for recursive or cyclic types. If multiple `lazy` rules match a target, the last matching rule wins:

```ts
/** @@ derive demo/Show lazy */
export function showLazy<A>(...args: [f: (self: Show<A>) => Show<A>]): Show<A> {
  const result: Show<A> = args[0]({ show: value => result.show(value) });
  return result;
}
```

## Built-In Derivation

When no evidence provider or rule takes precedence, the compiler synthesizes values for these types:

- The compiler builds string, number, bigint, `true`, `false`, and `null` literals. An in-scope `@@ implicit` for `null` still takes precedence.
- The compiler builds tuples element by element. It rejects variable-length and rest tuples.
- The compiler builds intersections by combining requirements across members such as `A & B`. It rejects non-objects, arrays, tuples, and members with call or construct signatures.
- The compiler builds objects property by property. Unless a provider or rule handles them, it rejects index signatures, arrays, tuples, and call or construct signatures.

Broad types without evidence or a matching rule, such as `Derive<number>()`, fail to derive.

### `unique symbol` Object Property Keys

Object derivation supports `unique symbol` keys alongside string keys when the symbol is available at runtime from one of these sources:

- A local or module `const` in scope and initialized before the `Derive` call.
- A well-known `Symbol.*` property when nothing in scope shadows the global `Symbol`.
- An exported namespace member or an accessible `static readonly` class member in the same file or another module.

Derivation fails for unavailable keys:

- Out-of-scope or shadowed symbols fail.
- Symbols used before declaration or during their own initialization fail.
- Same-file `declare` statements fail.
- Unexported namespace members fail.
- Inaccessible or `#private` class members fail.

For cross-module symbol keys, follow these import rules:

- The source module must export the symbol as a runtime value, not only through `export type`.
- An ordinary value import works with no extra configuration.
- If you use `import type` instead, `@@ location` or `importMap` works only for a direct `Derive<T>()` call whose type does not arrive through a type-only re-export.
- For generic, mapped, inferred, or `@@ auto` cases, use an ordinary runtime import for the module that exports the symbol.

## `Lazy<A>` (`tsplus/LazyArgument`)

When a parameter uses a generic function type tagged with `tsplus/LazyArgument`, the compiler wraps matching argument expressions in an arrow function:

```ts
/** @@ type tsplus/LazyArgument */
export interface Lazy<A> {
  (): A;
}

export function evaluate<A>(read: Lazy<A>): A {
  return read();
}

evaluate(1 + 2); // Compiled as: evaluate(() => 1 + 2)
evaluate(() => 1 + 2); // Passed as written.
```

Keep these limits in mind:

- The compiler inspects only the first declaration (`Declarations()[0]`) for `@@ type tsplus/LazyArgument`, and the type must take exactly 1 type argument.
- Automatic wrapping does not apply to `any`, `never`, or spread elements.
- The compiler cannot move an outer `await` or `yield` into the generated thunk. Evaluate outer ones before the call or pass an explicit arrow function. An `await` or `yield` inside a nested function still works.

For the full compiler reference and links to the Go derivation rule tests, read [tsplus/docs/tsplus/reference.md](../../../../tsplus/docs/tsplus/reference.md).
