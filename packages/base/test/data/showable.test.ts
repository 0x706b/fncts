import { Vector } from "@fncts/base/collection/immutable/Vector";
import { Pure } from "@fncts/base/control/Pure";
import { hashSymbol } from "@fncts/base/data/Hashable";
import {
  _show,
  show,
  showableSymbol,
  showComputationComplex,
  showComputationPrimitive,
  showWithOptions,
} from "@fncts/base/data/Showable";
import { getStringWidth } from "@fncts/base/data/Showable/util";

suite("Showable", () => {
  test("null prototype objects", () =>
    show(Object.assign(Object.create(null), { a: 1 }))
      .includes("a: 1")
      .assert(isTrue));

  test("inherited accessors are not invoked", () => {
    class Example {
      own = 1;
      get danger(): number {
        throw new Error("getter ran");
      }
    }
    const result = show(new Example());
    return (result.includes("own: 1") && result.includes("[Getter]")).assert(isTrue);
  });

  test("buffer and view metadata uses native accessors", () => {
    const buffer      = new Uint8Array([1, 2, 3]).buffer;
    const bufferShown = show(buffer);
    const viewShown   = show(new DataView(buffer, 1, 2));
    const sharedShown = typeof SharedArrayBuffer === "undefined" ? "byteLength: 3" : show(new SharedArrayBuffer(3));
    return (
      bufferShown.includes("byteLength: 3") &&
      bufferShown.includes("<01 02 03>") &&
      sharedShown.includes("byteLength: 3") &&
      viewShown.includes("byteLength: 2") &&
      viewShown.includes("byteOffset: 1") &&
      viewShown.includes("buffer: ArrayBuffer") &&
      viewShown.includes("byteLength: 3")
    ).assert(isTrue);
  });

  test("buffer and view subclass metadata overrides are not invoked", () => {
    class CustomBuffer extends ArrayBuffer {
      get byteLength(): number {
        throw new Error("buffer getter ran");
      }
    }
    const buffer    = new CustomBuffer(3);
    const view      = new DataView(buffer, 1, 2);
    const prototype = Object.create(DataView.prototype);
    for (const key of ["byteLength", "byteOffset", "buffer"]) {
      Object.defineProperty(prototype, key, {
        get() {
          throw new Error("view getter ran");
        },
      });
    }
    Object.setPrototypeOf(view, prototype);
    const bufferShown = show(buffer);
    const viewShown   = show(view);
    return (
      bufferShown.includes("byteLength: 3") &&
      viewShown.includes("byteLength: 2") &&
      viewShown.includes("byteOffset: 1") &&
      viewShown.includes("buffer: CustomBuffer")
    ).assert(isTrue);
  });

  test("depth cutoff keeps siblings balanced", () => {
    const result = showWithOptions({ a: { x: 1 }, b: { x: 2 } }, { depth: 0 });
    return (result.includes("a: [Object]") && result.includes("b: [Object]")).assert(isTrue);
  });

  test("string length limit applies in all layouts", () => {
    return [0, 2, 3, 4]
      .every((limit) =>
        [true, false].every((compact) =>
          [4, 80].every((breakLength) => {
            const result   = showWithOptions("abc", { maxStringLength: limit, compact, breakLength });
            const expected =
              limit < 3
                ? `'${"abc".slice(0, limit)}'... ${3 - limit} more character${3 - limit === 1 ? "" : "s"}`
                : "'abc'";
            return result === expected;
          }),
        ),
      )
      .assert(isTrue);
  });

  test("primitive custom values do not remain in the cycle stack", () => {
    const x           = { [showableSymbol]: showComputationPrimitive(Pure.succeedNow("X")) };
    const cyclic: any = { x };
    cyclic.self       = cyclic;
    const result      = show([x, x, cyclic, cyclic]);
    return (result.match(/X/g)?.length === 4 && result.match(/Circular/g)?.length === 2).assert(isTrue);
  });

  test("complex custom values respect depth before evaluating children", () => {
    const result  = showWithOptions([Vector.single(Vector.single(1)), Vector.single(Vector.single(2))], { depth: 0 });
    let evaluated = false;
    const custom  = {
      [showableSymbol]: showComputationComplex({
        indices: Pure.defer(() => {
          evaluated = true;
          return _show(1).map((s) => Conc.single(s));
        }),
      }),
    };
    showWithOptions([custom], { depth: 0 });
    return (result.match(/\[Vector\]/g)?.length === 2 && !evaluated).assert(isTrue);
  });

  test("arrays include extra properties without duplicating indices", () => {
    const symbol = Symbol("extra");
    // eslint-disable-next-line no-sparse-arrays
    const a: any[] = Object.assign([1, , 3], {
      label: "hello",
      "01": "leading",
      "1.0": "decimal",
      "4294967295": "large",
      [symbol]: 4,
    });
    Object.defineProperty(a, "hidden", { value: 5 });
    const visible = showWithOptions(a, { showHidden: false, maxArrayLength: 2 });
    const hidden  = showWithOptions(a, { showHidden: true, maxArrayLength: 2 });
    const empty   = show(Object.assign([], { label: "empty" }));
    return (
      ["label", "01", "1.0", "4294967295", "Symbol(extra)"].every((key) => visible.includes(key)) &&
      !visible.includes("hidden") &&
      hidden.includes("hidden") &&
      hidden.includes("[length]: 3") &&
      empty.includes("label") &&
      visible.includes("<1 empty item>") &&
      visible.includes("... 1 more item") &&
      !visible.includes("3,") &&
      !visible.includes("0: 1")
    ).assert(isTrue);
  });

  test("grouping array extras does not invoke indexed getters", () => {
    const array: any[] = [];
    Object.defineProperty(array, hashSymbol, { value: 7 });
    Object.defineProperty(array, "0", {
      enumerable: true,
      get() {
        throw new Error("getter ran");
      },
    });
    for (let i = 0; i < 10; i++) (array as any)[`a${i}`] = 1;
    const shown = showWithOptions(array, { showHidden: false });
    return (shown.includes("[Getter]") && shown.includes("a0: 1") && shown.includes("a9: 1")).assert(isTrue);
  });

  test("symbols respect enumerability", () => {
    const visible = Symbol("visible");
    const hidden  = Symbol("hidden");
    const value   = { [visible]: 1 };
    Object.defineProperty(value, hidden, { value: 2 });
    const a = showWithOptions(value, { showHidden: false });
    const b = showWithOptions(value, { showHidden: true });
    return (a.includes("Symbol(visible)") && !a.includes("Symbol(hidden)") && b.includes("Symbol(hidden)")).assert(
      isTrue,
    );
  });

  test("width counts complete Unicode code points", () =>
    (getStringWidth("x\u{E0100}") === 1 && getStringWidth("\u{20000}") === 2 && getStringWidth("abc") === 3).assert(
      isTrue,
    ));
});
