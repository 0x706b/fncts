import { Vector } from "@fncts/base/collection/immutable/Vector";
import { Pure } from "@fncts/base/control/Pure";
import { hashSymbol } from "@fncts/base/data/Hashable";
import {
  createShow,
  defaultShowStyle,
  formatBlock,
  formatValue,
  isShowable,
  makeFormatter,
  render,
  resolveShowConfig,
  show,
  showableSymbol,
  ShowDoc,
  ShowDocTag,
} from "@fncts/base/data/Showable";
import { resolveShowConfig as resolveShowConfigFromContext } from "@fncts/base/data/Showable/context";
import { getStringWidth } from "@fncts/base/data/Showable/util";
import * as Ansi from "@fncts/base/util/AnsiFormat";

suite("Showable", () => {
  suite("regression", () => {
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

    test("inherited throwing accessor under showableSymbol is ignored", () => {
      const proto = {};
      Object.defineProperty(proto, showableSymbol, {
        get() {
          throw new Error("showable getter ran");
        },
      });
      const instance = Object.create(proto);
      instance.a     = 1;
      const detected = isShowable(instance);
      const result   = show(instance);
      return (!detected && result.includes("a: 1")).assert(isTrue);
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

    test("invalid Date renders toString without throwing", () => {
      const invalid = new Date(NaN);
      return show(invalid).assert(strictEqualTo(invalid.toString()));
    });

    test("depth cutoff keeps siblings balanced", () => {
      const result = show({ a: { x: 1 }, b: { x: 2 } }, { depth: 0 });
      return (result.includes("a: [Object]") && result.includes("b: [Object]")).assert(isTrue);
    });

    test("string length limit applies in all layouts", () => {
      return [0, 2, 3, 4]
        .every((limit) =>
          [true, false].every((compact) =>
            [4, 80].every((breakLength) => {
              const result   = show("abc", { maxStringLength: limit, compact, breakLength });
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
      const x = {
        [showableSymbol]() {
          return Pure.succeedNow(ShowDoc.text("X"));
        },
      };
      const cyclic: any = { x };
      cyclic.self       = cyclic;
      const result      = show([x, x, cyclic, cyclic]);
      return (result.match(/X/g)?.length === 4 && result.match(/Circular/g)?.length === 2).assert(isTrue);
    });

    test("structurally equal distinct objects are not treated as circular", () => {
      const a      = Vector(1, 2, 3);
      const b      = Vector(1, 2, 3);
      const result = show({ a, b });
      return (!result.includes("Circular") && result.match(/Vector \[ 1, 2, 3 \]/g)?.length === 2).assert(isTrue);
    });

    test("complex custom values respect depth before evaluating children", () => {
      const result  = show([Vector.single(Vector.single(1)), Vector.single(Vector.single(2))], { depth: 0 });
      let evaluated = false;
      const custom  = {
        [showableSymbol]() {
          return formatBlock({
            summary: "Custom",
            prefix: ShowDoc.text("Custom"),
            open: "[",
            close: "]",
            entries: () =>
              Pure.defer(() => {
                evaluated = true;
                return formatValue(1).map((doc) => [doc]);
              }),
          });
        },
      };
      show([custom], { depth: 0 });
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
      const visible = show(a, { showHidden: false, maxArrayLength: 2 });
      const hidden  = show(a, { showHidden: true, maxArrayLength: 2 });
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
      const shown = show(array, { showHidden: false });
      return (shown.includes("[Getter]") && shown.includes("a0: 1") && shown.includes("a9: 1")).assert(isTrue);
    });

    test("symbols respect enumerability", () => {
      const visible = Symbol("visible");
      const hidden  = Symbol("hidden");
      const value   = { [visible]: 1 };
      Object.defineProperty(value, hidden, { value: 2 });
      const a = show(value, { showHidden: false });
      const b = show(value, { showHidden: true });
      return (a.includes("Symbol(visible)") && !a.includes("Symbol(hidden)") && b.includes("Symbol(hidden)")).assert(
        isTrue,
      );
    });

    test("width counts complete Unicode code points", () =>
      (getStringWidth("x\u{E0100}") === 1 && getStringWidth("\u{20000}") === 2 && getStringWidth("abc") === 3).assert(
        isTrue,
      ));
  });

  suite("pluggability", () => {
    class Secret {
      constructor(readonly value: string) {}
      [showableSymbol]() {
        return Pure.succeedNow(ShowDoc.text(`Secret(${this.value})`));
      }
    }

    test("custom formatter via options.formatters", () => {
      class Point {
        constructor(
          readonly x: number,
          readonly y: number,
        ) {}
      }
      const pointFormatter = makeFormatter(
        "point",
        (v): v is Point => v instanceof Point,
        (p) => Pure.succeedNow(ShowDoc.text(`(${p.x}, ${p.y})`)),
      );
      return show(new Point(3, 4), { formatters: [pointFormatter] }).assert(strictEqualTo("(3, 4)"));
    });

    test("custom formatter overrides Symbol.showable", () => {
      const redacted = makeFormatter(
        "redacted",
        (v): v is Secret => v instanceof Secret,
        () => Pure.succeedNow(ShowDoc.text("[REDACTED]")),
      );
      const defaultShown = show(new Secret("hunter2"));
      const overridden   = show(new Secret("hunter2"), { formatters: [redacted] });
      return (defaultShown === "Secret(hunter2)" && overridden === "[REDACTED]").assert(isTrue);
    });

    test("custom formatter overrides built-in Date and Array", () => {
      const dateFormatter = makeFormatter(
        "customDate",
        (v): v is Date => v instanceof Date,
        () => Pure.succeedNow(ShowDoc.text("<DATE>")),
      );
      const arrayFormatter = makeFormatter(
        "customArray",
        (v): v is Array<unknown> => Array.isArray(v),
        (arr) => Pure.succeedNow(ShowDoc.text(`<ARR:${arr.length}>`)),
      );
      return (
        show(new Date(0), { formatters: [dateFormatter] }) === "<DATE>" &&
        show([1, 2, 3], { formatters: [arrayFormatter] }) === "<ARR:3>"
      ).assert(isTrue);
    });

    test("overrideFormatters replaces defaults and falls back safely", () => {
      const onlyNumbers = makeFormatter(
        "onlyNumbers",
        (v): v is number => typeof v === "number",
        (n) => Pure.succeedNow(ShowDoc.text(`num:${n}`)),
      );
      const matched         = show(42, { overrideFormatters: [onlyNumbers] });
      const unmatched       = show("hello", { overrideFormatters: [onlyNumbers] });
      const unstringifiable = show(Object.create(null), { overrideFormatters: [] });
      return (matched === "num:42" && unmatched === "hello" && unstringifiable === "[object]").assert(isTrue);
    });

    test("createShow resolves and reuses configuration", () => {
      const customShow = createShow({ maxStringLength: 3, colors: false });
      return (customShow("abcdef") === "'abc'... 3 more characters" && customShow("xy") === "'xy'").assert(isTrue);
    });
  });

  suite("renderer", () => {
    test("single-line layout takes precedence for 8 short numbers with wide breakLength", () => {
      const result = show([1, 2, 3, 4, 5, 6, 7, 8], { breakLength: 100, showHidden: false });
      return (!result.includes("\n") && result === "Array(8) [ 1, 2, 3, 4, 5, 6, 7, 8 ]").assert(isTrue);
    });

    test("single-line layout takes precedence for truncated [1, 2] with wide breakLength", () => {
      const result = show([1, 2], { maxArrayLength: 1, breakLength: 100, showHidden: false });
      return (!result.includes("\n") && result === "Array(2) [ 1, ... 1 more item ]").assert(isTrue);
    });

    test("wraps multiline when exceeding breakLength", () => {
      const result = show([1, 2, 3, 4, 5], { breakLength: 20 });
      return result.includes("\n").assert(isTrue);
    });

    test("compact: false forces multiline layout", () => {
      const result = show({ a: 1, b: 2 }, { compact: false, breakLength: 200 });
      return (result.includes("\n") && result.includes("  a: 1,") && result.includes("  b: 2")).assert(isTrue);
    });

    test("groupElements true vs false on multiline array and typed array", () => {
      const arr                 = Array.from({ length: 20 }, (_, i) => i);
      const grouped             = show(arr, { breakLength: 40, groupElements: true });
      const ungrouped           = show(arr, { breakLength: 40, groupElements: false });
      const typed               = new Uint8Array(arr);
      const groupedTyped        = show(typed, { breakLength: 40, groupElements: true, showHidden: false });
      const ungroupedTyped      = show(typed, { breakLength: 40, groupElements: false, showHidden: false });
      const groupedLines        = grouped.split("\n").length;
      const ungroupedLines      = ungrouped.split("\n").length;
      const groupedTypedLines   = groupedTyped.split("\n").length;
      const ungroupedTypedLines = ungroupedTyped.split("\n").length;
      return (groupedLines < ungroupedLines && groupedTypedLines < ungroupedTypedLines).assert(isTrue);
    });

    test("truncated Vector with groupElements true keeps trailer on its own last line", () => {
      const vec         = Vector.from(Array.from({ length: 101 }, (_, i) => i));
      const shown       = show(vec, { maxArrayLength: 100, groupElements: true, breakLength: 40 });
      const lines       = shown.split("\n");
      const trailerLine = lines[lines.length - 2]!.trim();
      return trailerLine.assert(strictEqualTo("... 1 more item"));
    });

    test("indentationLevel indents nested multiline lines", () => {
      const result = show({ a: 1, b: 2 }, { compact: false, indentationLevel: 4 });
      const lines  = result.split("\n");
      return (lines[1]!.startsWith("      a: 1") && lines[2]!.startsWith("      b: 2") && lines[3] === "    }").assert(
        isTrue,
      );
    });

    test("colors: true emits ANSI codes and partial styles inherit defaults", () => {
      const customString = (s: string) => `<STR>${s}</STR>`;
      const colored      = show({ s: "hi", n: 42 }, { colors: true, styles: { string: customString } });
      return (colored.includes("<STR>'hi'</STR>") && colored.includes(defaultShowStyle.number("42"))).assert(isTrue);
    });

    test("custom ANSI stylize with colors: false still strips ANSI codes during width measurement", () => {
      const ansiStylize = (str: string) => `\u001b[38;5;196m${str}\u001b[0m`;
      const result      = show([1, 2, 3], { colors: false, showHidden: false, breakLength: 30, stylize: ansiStylize });
      return (!result.includes("\n") && result.includes("\u001b[38;5;196m")).assert(isTrue);
    });
  });

  suite("ShowDoc", () => {
    suite("constructors", () => {
      test("text", () => ShowDoc.text("hello").assert(deepEqualTo({ _tag: ShowDocTag.Text, text: "hello" })));

      test("styled", () =>
        ShowDoc.styled("42", "number").assert(deepEqualTo({ _tag: ShowDocTag.Styled, text: "42", group: "number" })));

      test("concat", () => {
        const a = ShowDoc.text("a");
        const b = ShowDoc.styled("1", "number");
        return ShowDoc.concat(a, b).assert(deepEqualTo({ _tag: ShowDocTag.Concat, docs: [a, b] }));
      });

      test("lines", () => {
        const a = ShowDoc.text("line1");
        const b = ShowDoc.text("line2");
        return ShowDoc.lines([a, b]).assert(deepEqualTo({ _tag: ShowDocTag.Lines, lines: [a, b] }));
      });

      test("block", () => {
        const prefix = ShowDoc.text("Obj");
        const entry  = ShowDoc.text("a: 1");
        return ShowDoc.block({
          prefix,
          open: "{",
          close: "}",
          entries: [entry],
          separator: ",",
          groupable: true,
          hasTrailer: false,
        }).assert(
          deepEqualTo({
            _tag: ShowDocTag.Block,
            prefix,
            open: "{",
            close: "}",
            entries: [entry],
            separator: ",",
            groupable: true,
            hasTrailer: false,
          }),
        );
      });

      test("empty", () => ShowDoc.empty.assert(deepEqualTo({ _tag: ShowDocTag.Text, text: "" })));

      test("indent defaults to 2 spaces and supports custom spaces", () => {
        const inner = ShowDoc.text("hello");
        return (
          ShowDoc.indent(inner).assert(deepEqualTo({ _tag: ShowDocTag.Indent, spaces: 2, doc: inner })) &&
          ShowDoc.indent(inner, 4).assert(deepEqualTo({ _tag: ShowDocTag.Indent, spaces: 4, doc: inner }))
        );
      });
    });

    suite("render", () => {
      test("method and pipeable render produce identical output", () => {
        const config = resolveShowConfig({
          stylize: (str, group) => `<${group}>${str}</${group}>`,
        });
        const doc = ShowDoc.concat(ShowDoc.text("x = "), ShowDoc.styled("42", "number"));
        return (
          doc.render(config).assert(strictEqualTo("x = <number>42</number>")) &&
          render(config)(doc).assert(strictEqualTo("x = <number>42</number>"))
        );
      });

      test("indent renders single-line, Lines, Block, nested Indent, and inline Concat correctly", () => {
        const config     = resolveShowConfig({ compact: false });
        const singleLine = ShowDoc.indent(ShowDoc.text("hi")).render(config);
        const custom     = ShowDoc.indent(ShowDoc.text("hi"), 4).render(config);
        const linesDoc   = ShowDoc.indent(ShowDoc.lines([ShowDoc.text("a"), ShowDoc.text("b")]), 2).render(config);
        const blockDoc   = ShowDoc.indent(
          ShowDoc.block({ open: "{", close: "}", entries: [ShowDoc.text("a: 1")] }),
          2,
        ).render(config);
        const nestedDoc = ShowDoc.indent(
          ShowDoc.lines([ShowDoc.text("outer"), ShowDoc.indent(ShowDoc.text("inner"), 2)]),
          2,
        ).render(config);
        const inlineDoc      = ShowDoc.concat(ShowDoc.text("a"), ShowDoc.indent(ShowDoc.text("b"), 2)).render(config);
        const inlineLinesDoc = ShowDoc.concat(
          ShowDoc.text("a"),
          ShowDoc.indent(ShowDoc.lines([ShowDoc.text("b"), ShowDoc.text("c")]), 2),
        ).render(config);
        const inlineWrappedLinesDoc = ShowDoc.concat(
          ShowDoc.text("a"),
          ShowDoc.lines([ShowDoc.indent(ShowDoc.text("b"), 2), ShowDoc.indent(ShowDoc.text("c"), 2)]),
        ).render(config);
        return (
          singleLine.assert(strictEqualTo("  hi")) &&
          custom.assert(strictEqualTo("    hi")) &&
          linesDoc.assert(strictEqualTo("  a\n  b")) &&
          blockDoc.assert(strictEqualTo("  {\n    a: 1\n  }")) &&
          nestedDoc.assert(strictEqualTo("  outer\n    inner")) &&
          inlineDoc.assert(strictEqualTo("ab")) &&
          inlineLinesDoc.assert(strictEqualTo("ab\n  c")) &&
          inlineWrappedLinesDoc.assert(strictEqualTo("ab\n  c")) &&
          (resolveShowConfigFromContext === resolveShowConfig).assert(isTrue)
        );
      });

      test("diagnostic ShowGroup styles emit expected ANSI codes", () => {
        const config = resolveShowConfig({ colors: true });
        return (
          ShowDoc.styled("e", "error")
            .render(config)
            .assert(strictEqualTo(Ansi.red("e"))) &&
          ShowDoc.styled("s", "success")
            .render(config)
            .assert(strictEqualTo(Ansi.green("s"))) &&
          ShowDoc.styled("w", "warning")
            .render(config)
            .assert(strictEqualTo(Ansi.yellow("w"))) &&
          ShowDoc.styled("i", "info")
            .render(config)
            .assert(strictEqualTo(Ansi.cyan("i"))) &&
          ShowDoc.styled("p", "primary")
            .render(config)
            .assert(strictEqualTo(Ansi.blue("p"))) &&
          ShowDoc.styled("b", "bold")
            .render(config)
            .assert(strictEqualTo(Ansi.bold("b"))) &&
          ShowDoc.styled("u", "underline")
            .render(config)
            .assert(strictEqualTo(Ansi.underline("u")))
        );
      });
    });

    suite("dim", () => {
      test("dims Text node", () =>
        ShowDoc.text("hello").dim.assert(deepEqualTo({ _tag: ShowDocTag.Styled, text: "hello", group: "dim" })));

      test("dims non-dim Styled node", () =>
        ShowDoc.styled("42", "number").dim.assert(deepEqualTo({ _tag: ShowDocTag.Styled, text: "42", group: "dim" })));

      test("preserves already-dim Styled node", () => {
        const dimmed = ShowDoc.styled("muted", "dim");
        return dimmed.dim.assert(strictEqualTo(dimmed));
      });

      test("recursively dims Concat and Lines", () => {
        const concatDoc = ShowDoc.concat(ShowDoc.text("a"), ShowDoc.styled("1", "number"));
        const linesDoc  = ShowDoc.lines([ShowDoc.text("x"), ShowDoc.styled("true", "boolean")]);
        return (
          concatDoc.dim.assert(
            deepEqualTo({
              _tag: ShowDocTag.Concat,
              docs: [
                { _tag: ShowDocTag.Styled, text: "a", group: "dim" },
                { _tag: ShowDocTag.Styled, text: "1", group: "dim" },
              ],
            }),
          ) &&
          linesDoc.dim.assert(
            deepEqualTo({
              _tag: ShowDocTag.Lines,
              lines: [
                { _tag: ShowDocTag.Styled, text: "x", group: "dim" },
                { _tag: ShowDocTag.Styled, text: "true", group: "dim" },
              ],
            }),
          )
        );
      });

      test("recursively dims Block with prefix and preserves metadata", () => {
        const withPrefix = ShowDoc.block({
          prefix: ShowDoc.text("Proto"),
          open: "{",
          close: "}",
          entries: [ShowDoc.styled("1", "number")],
          separator: ";",
          groupable: true,
          hasTrailer: true,
        });
        const withoutPrefix = ShowDoc.block({
          open: "[",
          close: "]",
          entries: [ShowDoc.text("a")],
          separator: ",",
          groupable: false,
          hasTrailer: false,
        });
        return (
          withPrefix.dim.assert(
            deepEqualTo({
              _tag: ShowDocTag.Block,
              prefix: { _tag: ShowDocTag.Styled, text: "Proto", group: "dim" },
              open: "{",
              close: "}",
              entries: [{ _tag: ShowDocTag.Styled, text: "1", group: "dim" }],
              separator: ";",
              groupable: true,
              hasTrailer: true,
            }),
          ) &&
          withoutPrefix.dim.assert(
            deepEqualTo({
              _tag: ShowDocTag.Block,
              prefix: undefined,
              open: "[",
              close: "]",
              entries: [{ _tag: ShowDocTag.Styled, text: "a", group: "dim" }],
              separator: ",",
              groupable: false,
              hasTrailer: false,
            }),
          )
        );
      });
      test("recursively dims Indent and preserves spaces", () => {
        const indentDoc = ShowDoc.indent(ShowDoc.styled("hello", "error"), 4);
        return indentDoc.dim.assert(
          deepEqualTo({
            _tag: ShowDocTag.Indent,
            spaces: 4,
            doc: { _tag: ShowDocTag.Styled, text: "hello", group: "dim" },
          }),
        );
      });
    });

    suite("match", () => {
      test("dispatches to matching handler with narrowed variant", () => {
        const docs: ReadonlyArray<[ShowDoc, string]> = [
          [ShowDoc.text("t"), "Text:t"],
          [ShowDoc.styled("s", "string"), "Styled:s:string"],
          [ShowDoc.concat(ShowDoc.text("a"), ShowDoc.text("b")), "Concat:2"],
          [ShowDoc.lines([ShowDoc.text("l")]), "Lines:1"],
          [ShowDoc.block({ open: "{", close: "}", entries: [] }), "Block:{}"],
          [ShowDoc.indent(ShowDoc.text("i"), 4), "Indent:4"],
        ];
        return docs
          .every(([doc, expected]) => {
            const matched = doc.match({
              Text: (d) => `Text:${d.text}`,
              Styled: (d) => `Styled:${d.text}:${d.group}`,
              Concat: (d) => `Concat:${d.docs.length}`,
              Lines: (d) => `Lines:${d.lines.length}`,
              Block: (d) => `Block:${d.open}${d.close}`,
              Indent: (d) => `Indent:${d.spaces}`,
            });
            return matched === expected;
          })
          .assert(isTrue);
      });
    });

    suite("guards", () => {
      test("isText, isStyled, isConcat, isLines, isBlock, isIndent", () => {
        const textDoc   = ShowDoc.text("t");
        const styledDoc = ShowDoc.styled("s", "string");
        const concatDoc = ShowDoc.concat(textDoc);
        const linesDoc  = ShowDoc.lines([textDoc]);
        const blockDoc  = ShowDoc.block({ open: "{", close: "}", entries: [] });
        const indentDoc = ShowDoc.indent(textDoc);
        return (
          textDoc.isText().assert(isTrue) &&
          textDoc.isStyled().assert(isFalse) &&
          textDoc.isConcat().assert(isFalse) &&
          textDoc.isLines().assert(isFalse) &&
          textDoc.isBlock().assert(isFalse) &&
          textDoc.isIndent().assert(isFalse) &&
          styledDoc.isText().assert(isFalse) &&
          styledDoc.isStyled().assert(isTrue) &&
          styledDoc.isConcat().assert(isFalse) &&
          styledDoc.isLines().assert(isFalse) &&
          styledDoc.isBlock().assert(isFalse) &&
          styledDoc.isIndent().assert(isFalse) &&
          concatDoc.isText().assert(isFalse) &&
          concatDoc.isStyled().assert(isFalse) &&
          concatDoc.isConcat().assert(isTrue) &&
          concatDoc.isLines().assert(isFalse) &&
          concatDoc.isBlock().assert(isFalse) &&
          concatDoc.isIndent().assert(isFalse) &&
          linesDoc.isText().assert(isFalse) &&
          linesDoc.isStyled().assert(isFalse) &&
          linesDoc.isConcat().assert(isFalse) &&
          linesDoc.isLines().assert(isTrue) &&
          linesDoc.isBlock().assert(isFalse) &&
          linesDoc.isIndent().assert(isFalse) &&
          blockDoc.isText().assert(isFalse) &&
          blockDoc.isStyled().assert(isFalse) &&
          blockDoc.isConcat().assert(isFalse) &&
          blockDoc.isLines().assert(isFalse) &&
          blockDoc.isBlock().assert(isTrue) &&
          blockDoc.isIndent().assert(isFalse) &&
          indentDoc.isText().assert(isFalse) &&
          indentDoc.isStyled().assert(isFalse) &&
          indentDoc.isConcat().assert(isFalse) &&
          indentDoc.isLines().assert(isFalse) &&
          indentDoc.isBlock().assert(isFalse) &&
          indentDoc.isIndent().assert(isTrue)
        );
      });
    });

    suite("prototype styling regression", () => {
      test("inherited property key, punctuation, and value use dim group while own property keeps normal styling", () => {
        const proto     = { inherited: 2 };
        const obj       = Object.create(proto) as { own: number };
        obj.own         = 1;
        const formatted = show(obj, {
          stylize: (str, group) => `<${group}>${str}</${group}>`,
        });
        return (
          formatted.includes("own: <number>1</number>").assert(isTrue) &&
          formatted.includes("<dim>inherited</dim><dim>: </dim><dim>2</dim>").assert(isTrue) &&
          formatted.includes("<dim>own</dim>").assert(isFalse)
        );
      });
    });
  });
});
