import { ShowDoc } from "@fncts/base/data/Showable";

export function info(s: string): ShowDoc {
  return ShowDoc.styled(s, "success");
}

export function error(s: string): ShowDoc {
  return ShowDoc.styled(s, "error");
}

export function warn(s: string): ShowDoc {
  return ShowDoc.styled(s, "warning");
}

export function primary(s: string): ShowDoc {
  return ShowDoc.styled(s, "primary");
}

export function detail(s: string): ShowDoc {
  return ShowDoc.styled(s, "info");
}

export function fr(s: string): ShowDoc {
  return ShowDoc.text(s);
}

export function dim(s: string): ShowDoc {
  return ShowDoc.styled(s, "dim");
}

export function bold(s: string): ShowDoc {
  return ShowDoc.styled(s, "bold");
}

export function underlined(s: string): ShowDoc {
  return ShowDoc.styled(s, "underline");
}

export const sp: ShowDoc = ShowDoc.text(" ");
