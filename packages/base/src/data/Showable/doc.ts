import type { ShowGroup } from "./styles.js";

export type ShowDoc =
  | { readonly _tag: "Text"; readonly text: string }
  | { readonly _tag: "Styled"; readonly text: string; readonly group: ShowGroup }
  | { readonly _tag: "Concat"; readonly docs: ReadonlyArray<ShowDoc> }
  | { readonly _tag: "Lines"; readonly lines: ReadonlyArray<ShowDoc> }
  | {
      readonly _tag: "Block";
      readonly prefix?: ShowDoc;
      readonly open: string;
      readonly close: string;
      readonly entries: ReadonlyArray<ShowDoc>;
      readonly separator?: string;
      readonly groupable?: boolean;
      readonly hasTrailer?: boolean;
    };

export const ShowDoc = {
  text(text: string): ShowDoc {
    return { _tag: "Text", text };
  },
  styled(text: string, group: ShowGroup): ShowDoc {
    return { _tag: "Styled", text, group };
  },
  concat(...docs: ReadonlyArray<ShowDoc>): ShowDoc {
    return { _tag: "Concat", docs };
  },
  lines(lines: ReadonlyArray<ShowDoc>): ShowDoc {
    return { _tag: "Lines", lines };
  },
  block(args: Omit<Extract<ShowDoc, { readonly _tag: "Block" }>, "_tag">): ShowDoc {
    return { _tag: "Block", ...args };
  },
  empty: { _tag: "Text", text: "" } as ShowDoc,
} as const;
