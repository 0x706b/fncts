# Rewrites, Configuration, and Tooling

## `Do` Blocks

A monadic operation returns a value inside a wrapper type, such as `Option<A>`. A bind extracts the inner value from that wrapper for the next step. `Do` rewrites a sequence of binds into nested `flatMap` and `map` calls. The library supplies `map` and `flatMap` extensions for the type. `Do` itself has no runtime implementation.

```ts
/** @@ type demo/Option */
export type Option<A> =
  | { readonly kind: "some"; readonly value: A }
  | { readonly kind: "none" };

/** @@ fluent demo/Option map */
export function mapOption<A, B>(self: Option<A>, f: (value: A) => B): Option<B> {
  return self.kind === "some" ? { kind: "some", value: f(self.value) } : self;
}

/** @@ fluent demo/Option flatMap */
export function flatMapOption<A, B>(self: Option<A>, f: (value: A) => Option<B>): Option<B> {
  return self.kind === "some" ? f(self.value) : self;
}

function parseNumber(text: string): Option<number> {
  const value = Number(text);
  return text.trim() !== "" && Number.isFinite(value)
    ? { kind: "some", value }
    : { kind: "none" };
}

function reciprocal(value: number): Option<number> {
  return value === 0 ? { kind: "none" } : { kind: "some", value: 1 / value };
}

function describeReciprocal(text: string): Option<string> {
  return Do($ => {
    const value = $(parseNumber(text));
    const inverse = $(reciprocal(value));
    return inverse.toFixed(2);
  });
}

describeReciprocal("4"); // { kind: "some", value: "0.25" }
describeReciprocal("0"); // { kind: "none" }
describeReciprocal("not a number"); // { kind: "none" }
```

The compiler uses `flatMap` for intermediate binds because the next step returns another `Option`. It uses `map` for the final bind because the final body returns a plain value. The explicit equivalent is:

```ts
function describeReciprocalExplicit(text: string): Option<string> {
  return flatMapOption(parseNumber(text), value =>
    mapOption(reciprocal(value), inverse => inverse.toFixed(2))
  );
}
```

### Final Bind and Callback Restrictions

Follow these rules inside a `Do` callback:

- To end with an expression that already returns an `Option`, write a final bind such as `return $(reciprocal(value))`. The compiler uses that operation directly instead of appending a final `map`.
- The callback must be a synchronous block arrow function with at least one `$` bind call.
- Put each bind directly in a top-level single-variable `const` initializer, an expression statement, or the final `return`. The compiler does not recognize `let` or `var` as binds.
- Do not use early or nested `return`, `await`, or `yield` as part of the sequence.
- The target type must supply `map` and `flatMap` extensions that accept every bound operation in the block.

## Built-In Macros (`@@ macro`) and `lib.tsplus.d.ts`

`@@ macro` selects a built-in compiler rewrite rule by annotation name rather than by the identifier name at the call site. Libraries cannot define custom macro rules.

| Annotation | Behavior and limits |
| --- | --- |
| `@@ macro identity` | Replaces a call with its single argument. The compiler rejects spread arguments and optional chaining. |
| `@@ macro remove` | Drops the call without evaluating its arguments. |
| `@@ macro pipe` | Threads a starting value through functions in order (`pipe(value, f, g)`). It requires a starting value and rejects spread arguments and optional chaining. |

When `tsPlusEnabled` is `true` and `noLib` is not set, the compiler includes `lib.tsplus.d.ts` automatically even with an explicit `lib` array. That file declares three compile-time built-ins:

- `Pipeable(f)`: converts a fluent function into a pipeable function (read [Extensions](./extensions.md#converting-fluent-functions-with-pipeablef)).
- `Derive<T>(explain?)`: requests compile-time derivation (read [Derivation](./derivation.md)).
- `Do(f)`: rewrites monadic bind blocks (read [`Do` Blocks](#do-blocks)).

## Tail-Call Optimization (`@@ tailRec`)

`@@ tailRec` compiles direct self-calls in tail position into a loop:

```ts
/** @@ tailRec */
export function count(n: number): number {
  if (n <= 0) {
    return 0;
  }
  return count(n - 1);
}
```

Follow these rules and restrictions:

- Apply `@@ tailRec` only to synchronous function declarations and `const` arrow functions.
- Write direct tail self-calls. `return count(n - 1)` works, but `return 1 + count(n - 1)` does not.
- The compiler rejects recursive calls inside `try` blocks.
- The compiler rejects recursive calls with spread arguments.

## Trace Injection (`__tsplusTrace`)

A final optional parameter named `__tsplusTrace` requests a compile-time source location string formatted as `file:line:column`:

```ts
export function log(message: string, __tsplusTrace?: string): void {
  console.log(__tsplusTrace, message);
}

log("hello"); // Compiler injects "path/to/file.ts:line:column".
log("hello", "custom:1:1"); // Explicit argument takes precedence.
```

Follow these trace rules:

- An enclosing `function` declaration with a `__tsplusTrace` parameter forwards its own trace value into nested traced calls. Arrow functions and function expressions do not forward their own trace.
- An explicit argument takes precedence over automatic injection.
- A rest parameter named `__tsplusTrace` does not request trace injection.
- Getters (`@@ getter`) also support a final optional `__tsplusTrace` parameter.

## Module Paths and `tsplus.config.json`

When another file uses an extension or symbol key, the compiler needs a runtime module path for the generated import.

- `/** @@ location "module/path" */` sets the module path explicitly and takes precedence over `importMap`.
- If neither `@@ location` nor `importMap` supplies a required path, the compiler reports an error.
- A relative location must resolve from every consumer file. A package specifier must point to an exported module.

Select a mapping file with `compilerOptions.tsPlusConfig` (relative paths resolve from the directory that contains `tsconfig.json`):

```json
{
  "importMap": { "^.*/box\\.ts$": "./box.js" },
  "traceMap": { "^.*/demo/": "demo/" }
}
```

Follow these rules for `importMap` and `traceMap`:

- `importMap` rewrites source paths to generated import specifiers.
- `traceMap` rewrites the file portion of injected `__tsplusTrace` strings. If no rule matches, the compiler keeps the original path.
- Each map applies the first matching pattern.
- Patterns and source paths must be single-line ASCII without `\r` or `\n`.
- Patterns must match some text.
- Patterns cannot use lookarounds, backreferences, or POSIX classes (`[:`).
- Patterns cannot use inline flags or named groups (`(?` other than `(?:`).
- Patterns cannot use captures inside repeated groups or non-whitelisted backslash escapes.

## Global Imports (`@@ global`)

`@@ global` exposes a named import across the project without requiring local imports at each use site:

```ts
/** @@ global */
import { item as globalItem } from "your-package";
export {};
```

Follow these rules:

- The compiler registers only named imports from non-relative module paths.
- Local bindings (including local types) take precedence over global imports.
- If two global imports register the same name, the last registration wins.
- Consumer files that receive generated runtime imports must be modules rather than scripts, so add `export {}` if needed. Type-only global uses do not require `export {}`.

## Compiler Configuration (`tsconfig.json`)

This configuration belongs under `compilerOptions`, and standard TypeScript does not implement it:

| Key | Type | Default and behavior |
| --- | --- | --- |
| `tsPlusEnabled` | `boolean` | `true`. Set to `false` to disable `tsplus` for the project. |
| `tsPlusConfig` | `string` | Unset. Path to `tsplus.config.json`, relative to `tsconfig.json`. |
| `tsPlusTypes` | `string[]` | Unset. List of external annotation JSON paths or module names. The compiler uses only the first resolved non-relative module entry in this array and skips later ones. Package discovery still runs. |
| `experimentalHigherKindedTypes` | `boolean` | `false`. Enables native HKT (read [Higher-Kinded Types](./hkt.md)) and zero-required-parameter top-level generic `@@ implicit` factory functions. |

When `tsPlusEnabled` is `true`, the compiler includes `lib.tsplus.d.ts` automatically even with an explicit `lib` array. Setting `noLib: true` prevents automatic inclusion.

## External Annotation JSON Files

External annotation files attach tags and extensions to declarations without editing their source files. The compiler resolves them in this order:

1. Entries in `compilerOptions.tsPlusTypes` (relative paths resolve from the directory that contains `tsconfig.json`).
2. `tsPlusTypes` (a string or array of strings) in a library's `package.json`.
3. Separate annotation packages named `@tsplus-types/scope__pkg` for `@scope/pkg`.

Use this JSON format:

```json
{
  "./box": [
    {
      "definitionName": "Box",
      "definitionKind": "interface",
      "extensions": [{ "kind": "type", "typeName": "demo/Box" }]
    }
  ]
}
```

Follow these rules:

- Supported `definitionKind` values are `const`, `function`, `interface`, `class`, and `type`.
- Extension records use `kind` and `typeName`, plus `name` and `priority` where applicable.
- JSON encodes `priority` as a string.
- The first annotation file that matches a module supplies its external annotations.
- If a declaration already has a source `@@` annotation in its first JSDoc comment, the source annotations take precedence over external annotations.

## Declaration Emit, LSP, and Project Requirements

Keep these output and tooling limits in mind:

- With `declaration: true`, the compiler preserves the annotations that consumers need in emitted `.d.ts` files. Published libraries must ship both declarations and runtime JavaScript at the module paths referenced by their extensions.
- The language server (`tsc --lsp`) supplies completion, hover, signature help, definitions, references, and highlights for supported extensions. Rename does not cover every extension usage or update annotation text.
- Rewrites that depend on project types require full project compilation. Single-file transpilers do not run them. Only declarations included in the project (through imports, `files`, or `include`) can supply extensions or evidence.
- The compiler rejects a nonempty legacy `transformers` configuration because this port cannot run legacy JavaScript or TypeScript compiler plugins.

For the full compiler reference manual, read [tsplus/docs/tsplus/reference.md](../../../../tsplus/docs/tsplus/reference.md).
