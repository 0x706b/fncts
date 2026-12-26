---
name: ts-plus
description: User-facing reference for tsplus JSDoc annotations, extensions, derivation, higher-kinded types, rewrites, and compiler configuration
---

# TS Plus

`tsplus` is a modified TypeScript compiler that reads JSDoc annotations. Separate `@@` from the command with whitespace, as in `/** @@ type demo/Box */`. The compiler rewrites annotated code into plain JavaScript. It does not add properties to objects or change prototypes.

Rewrites that depend on project types require project-based compilation, because single-file transpilers do not run them. When `tsPlusEnabled` is `true` and `noLib` is not set, the compiler includes `lib.tsplus.d.ts` automatically. That library declares the compile-time built-ins `Do`, `Derive`, and `Pipeable`.

Read only the reference file that matches your task:

| Topic | Main annotations and syntax | Reference |
| --- | --- | --- |
| Type tags and extensions | `@@ type`, `@@ companion`, `@@ no-inherit`, `@@ fluent`, `@@ pipeable`, `Pipeable(f)`, `@@ getter`, `@@ static`, `__call`, `@@ index`, `@@ pipeable-index`, `@@ operator`, `@@ pipeable-operator`, `@@ unify` | [references/extensions.md](./references/extensions.md) |
| Derivation and `Lazy<A>` | `Derive<T>()`, `Derive<T>("explain")`, `@@ implicit`, `@@ implicit local`, `@@ auto`, `@@ derive` (`nominal`, `Target<actions>`, `Target[ArgTag]<actions>`, `lazy`), `unique symbol` keys, `Lazy<A>` (`tsplus/LazyArgument`) | [references/derivation.md](./references/derivation.md) |
| Higher-kinded types | `experimentalHigherKindedTypes`, `Kind<...>`, `Out<_>`, `In<_>`, `InOut<_>`, partial constructors, `Forall`, shadowing, covariant union unification, limits | [references/hkt.md](./references/hkt.md) |
| Rewrites, configuration, and tooling | `Do`, `@@ macro` (`identity`, `remove`, `pipe`), `lib.tsplus.d.ts`, `@@ tailRec`, `__tsplusTrace`, `@@ location`, `tsplus.config.json`, `@@ global`, `compilerOptions`, external annotation JSON, `.d.ts` emit, `tsc --lsp` | [references/rewrites-and-config.md](./references/rewrites-and-config.md) |

## Core Authoring Reminders

These three rules prevent the most common `tsplus` errors:

- Export extensions and keep variable extensions in single declarations. Only exported declarations inside the project can supply extensions or global `@@ implicit` evidence. Local `@@ implicit local` variables and function parameters work without `export`.
- If another file uses your extensions or `import type` symbol keys, set `@@ location "module/path"` or configure `importMap` in `tsplus.config.json`.
- Remember how the compiler handles priorities. In `parser/tsplus.go`, the compiler clamps `fluent`, `pipeable`, `operator`, and `pipeable-operator` priorities at `0`. In `tsplus_derivation.go`, the compiler does not clamp `@@ derive` rule priorities.

For deeper compiler details, read [tsplus/docs/tsplus/reference.md](../../../tsplus/docs/tsplus/reference.md) for the full annotation reference manual. Read [tsplus/docs/tsplus/higher-kinded-types.md](../../../tsplus/docs/tsplus/higher-kinded-types.md) for HKT internals, inference replay, and regression tests.
