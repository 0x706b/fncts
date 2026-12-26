# Type Tags and Extensions

`tsplus` attaches operations to types through JSDoc annotations. Put whitespace between `@@` and the command, as in `/** @@ type demo/Box */`. The compiler rewrites uses into plain JavaScript calls. It does not add properties to objects or change prototypes.

| Syntax you want to use | Extension form |
| --- | --- |
| `box.map(f)` | [Fluent methods](#fluent-methods) |
| `box.mapWith(f)` or `mapWith(f)(box)` | [Pipeable methods](#pipeable-methods) |
| `box.item` | [Getters](#getters) |
| `Box.of(2)` or `Box.empty` | [Static members](#static-members) |
| `Box(2)` or `box(f)` | [Callable extensions](#callable-extensions) |
| `box[0]` | [Index extensions](#index-extensions) |
| `box + other` | [Operator extensions](#operator-extensions) |

To change an inferred union type instead of adding an operation, read [Union unification](#union-unification).

## Type Tags and Declaration Rules

A tag is a text label that links a type to its extensions. A receiver is the value that an operation acts on, such as `box` in `box.map(f)`. A companion names operations attached to the type symbol itself, such as `Box.of(2)`. A companion does not require a runtime JavaScript object named `Box`.

| Annotation | Effect |
| --- | --- |
| `@@ type <tag>` | Adds a tag to a class, interface, or type alias. |
| `@@ companion <tag>` | Adds a companion tag to a class, interface, or type alias for static extensions. |
| `@@ no-inherit <tag>` | Excludes an inherited tag from a class, interface, or type alias. |

Tag matching is nominal rather than structural. Nominal matching matches a type by its tag name. Structural matching matches a type by its property shape.

Follow these declaration rules:

- Derived types inherit tags from their base types unless you exclude a tag with `@@ no-inherit <tag>`.
- A type does not receive a tag because its properties match those of a tagged type.
- You can tag built-in types such as `String` or `Array` through their interface declarations.
- Export every declaration that supplies an extension.
- If a variable supplies an extension, put it in its own single variable declaration statement.
- The exposed name in the annotation can differ from the exported identifier name.
- If another file uses an extension or emits its `.d.ts` file, configure a module path with `@@ location` or `importMap`. Read [Rewrites, Configuration, and Tooling](./rewrites-and-config.md#module-paths-and-tsplusconfigjson).

The examples below share this declaration and value:

```ts
/**
 * @@ type demo/Box
 * @@ companion demo/BoxOps
 */
export interface Box<A> {
  readonly value: A;
}

const box: Box<number> = { value: 2 };
```

## Fluent Methods

Use `@@ fluent <tag> <name> [priority]` when the implementation takes the receiver as its first argument.

```ts
/** @@ fluent demo/Box map */
export function transform<A, B>(self: Box<A>, f: (value: A) => B): Box<B> {
  return { value: f(self.value) };
}

const next = box.map(n => n + 1); // { value: 3 }
```

Compiled call:

```ts
const next = transform(box, n => n + 1);
```

## Pipeable Methods

Use `@@ pipeable <tag> <name> [priority]` when the implementation returns a function that takes only the receiver.

```ts
/** @@ pipeable demo/Box mapWith */
export function mapWith<A, B>(f: (value: A) => B) {
  return (self: Box<A>): Box<B> => ({ value: f(self.value) });
}

const viaMethod = box.mapWith((n: number) => n + 1); // { value: 3 }
const viaCall = mapWith((n: number) => n + 1)(box); // { value: 3 }
```

Compiled method call:

```ts
const viaMethod = mapWith((n: number) => n + 1)(box);
```

### Converting fluent functions with `Pipeable(f)`

Use the built-in `Pipeable` helper from `lib.tsplus.d.ts` to turn a receiver-first function into a pipeable function:

```ts
const mapFromTransform = Pipeable(transform);
mapFromTransform((n: number) => n + 1)(box); // { value: 3 }
```

Follow these requirements for `Pipeable(f)`:

- Assign the result in a single named variable declaration.
- Pass a single non-spread argument without optional chaining. The compiler rejects `Pipeable?.(f)`.
- Make sure that the input function has a single call signature and at least one parameter (`self`).
- Do not return a type predicate (`x is T`) from the input function.
- Do not use rest parameters or an explicit `this` parameter in the input function.

## Getters

Use `@@ getter <tag> <name>` to run a function when code reads a property. The implementation takes the receiver and can also accept a final optional `__tsplusTrace` parameter. Read [Trace injection](./rewrites-and-config.md#trace-injection-__tsplustrace) for details.

```ts
/** @@ getter demo/Box item */
export function readItem<A>(self: Box<A>): A {
  return self.value;
}

const value = box.item; // 2
```

Compiled read:

```ts
const value = readItem(box);
```

## Static Members

Use `@@ static <companion-tag> <name>` to attach a function or value export to a companion:

```ts
/** @@ static demo/BoxOps of */
export function makeBox<A>(value: A): Box<A> {
  return { value };
}

/** @@ static demo/BoxOps empty */
export const emptyBox: Box<undefined> = { value: undefined };

const created = Box.of(2); // { value: 2 }
const empty = Box.empty; // { value: undefined }
```

Compiled uses:

```ts
const created = makeBox(2);
const empty = emptyBox;
```

Use an instance type tag instead of a companion tag to expose a static member on instances. Unlike a getter or fluent method, the implementation does not receive the instance. Static extensions are read-only. If you place `@@ static` directly on a type declaration, it works only on named `class` declarations. The compiler ignores it on `interface` and `type` declarations:

```ts
/** @@ static demo/Box zero */
export const zero = 0;

box.zero; // 0
```

## Callable Extensions

Use `__call` as the exposed name to make a companion or instance callable:

```ts
/** @@ static demo/BoxOps __call */
export function callBox<A>(value: A): Box<A> {
  return { value };
}

/** @@ fluent demo/Box __call */
export function applyBox<A, B>(self: Box<A>, f: (value: A) => B): B {
  return f(self.value);
}

Box(2); // callBox(2) -> { value: 2 }
box(n => n + 1); // applyBox(box, n => n + 1) -> 3
```

A static `__call` receives only the written arguments (`Box(2)` calls `callBox(2)`). A fluent `__call` receives the instance first (`box(f)` calls `applyBox(box, f)`).

## Index Extensions

Use `@@ index <tag>` for bracket reads such as `box[0]`. The implementation takes the receiver first and the index second:

```ts
/** @@ index demo/Box */
export function at<A>(self: Box<A>, index: number): A | undefined {
  return index === 0 ? self.value : undefined;
}

box[0]; // at(box, 0) -> 2
```

Use `@@ pipeable-index <tag>` when the implementation takes the index first and returns a function taking the receiver:

```ts
/** @@ pipeable-index demo/Box */
export function atIndex(index: number) {
  return <A>(self: Box<A>): A | undefined => index === 0 ? self.value : undefined;
}

box[0]; // atIndex(0)(box) -> 2
```

An index extension takes precedence over ordinary index lookup for reads. Index extensions are read-only and do not supply a writable target for `box[0] = value`. If the type already has a native writable index signature, writes, updates, and deletes skip the extension and use native indexing. On reads, the compiler tests only the first relevant tag with an indexer and its first signature. If that signature does not match, the compiler falls back to native indexing and does not try later index extensions.

## Operator Extensions

Use `@@ operator <tag> <symbol> [priority]` for a binary operator whose implementation takes the left operand first and the right operand second. Use `@@ pipeable-operator <tag> <symbol> [priority]` when the first call takes the right operand and returns a function taking the left operand.

```ts
/** @@ operator demo/Box + */
export function add(left: Box<number>, right: Box<number>): number {
  return left.value + right.value;
}

/** @@ pipeable-operator demo/Box - */
export function subtract(right: Box<number>) {
  return (left: Box<number>): number => left.value - right.value;
}

box + Box.of(3); // add(box, Box.of(3)) -> 5
box - Box.of(3); // subtract(Box.of(3))(box) -> -1
```

Both forms evaluate operands from left to right. For `&&`, `||`, and `??`, an extension evaluates both operands even when the ordinary operator stops early. The compiler searches the left operand before the right operand. If it tries extension signatures and none match, it reports an error instead of falling back to the ordinary operator.

| Operator group | Supported symbols |
| --- | --- |
| Arithmetic | `+` `-` `*` `**` `/` `%` |
| Comparison | `<` `<=` `>` `>=` `==` `===` `!=` `!==` |
| Bitwise and shift | `&` `\|` `^` `<<` `>>` `>>>` |
| Logical and nullish | `&&` `\|\|` `??` |

## Selection, Priority, and Limits

The compiler uses these rules to select an extension:

- Ordinary named properties and call signatures take precedence over extensions.
- For `box.name(...)`, the compiler tries fluent methods before getters and instance static extensions.
- If a fluent method exists for that name and none of its signatures match, the compiler reports an error.
- If both `@@ fluent` and `@@ pipeable` share the same tag and name, the fluent declarations take precedence.
- `fluent`, `pipeable`, `operator`, and `pipeable-operator` accept an optional numeric priority as the last argument (default `0`).
- Lower priority numbers run first.
- Equal priorities keep registration order within each group.
- For equally ranked operator entries, the compiler tries receiver-first (`@@ operator`) entries before pipeable (`@@ pipeable-operator`) entries.
- Extension access and calls do not support optional chaining such as `box?.map(f)`.

Note: In `tsplus/tsc/internal/parser/tsplus.go`, `tsPlusPriority` clamps any priority less than or equal to `0` to `0` for `fluent`, `pipeable`, `operator`, and `pipeable-operator`. As a result, negative priorities behave like `0`. This differs from `tsplus/docs/tsplus/reference.md`, which shows `-1` as a priority example.

## Union Unification

Use `@@ unify <tag>` to register a function whose return type describes a common result type for an inferred union. The compiler uses the return type only. It does not call the function or change the emitted JavaScript value.

- `@@ unify` registers only on `function` declarations.
- The last registered unifier for a tag overwrites earlier ones.
- The compiler reads only direct `@@ type` tags on the first member of the union, not inherited tags.
- Unification does not apply to a named union alias.
- The compiler ignores return unions that have more members than the input union.

```ts
/** @@ type demo/TextBox */
export interface TextBox {
  readonly value: string;
}

/** @@ type demo/NumberBox */
export interface NumberBox {
  readonly value: number;
}

/**
 * @@ unify demo/TextBox
 * @@ unify demo/NumberBox
 */
export declare function unifyBox<T extends TextBox | NumberBox>(self: T): Box<T["value"]>;

const textBox: TextBox = { value: "two" };
const numberBox: NumberBox = { value: 2 };
export const either = Math.random() < 0.5 ? textBox : numberBox; // Box<string | number>
```

For the full compiler annotation reference, read [tsplus/docs/tsplus/reference.md](../../../../tsplus/docs/tsplus/reference.md).
