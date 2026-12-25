import { type CopyValues, fillCopy, splitCopyList } from "../../../src/shared/copy/format";
import texts from "./copy.generated.json";

export function t(code: string, values: CopyValues = {}): string {
  const text = (texts as Record<string, string>)[code];
  if (text === undefined) throw new Error(`Falta ${code}`);
  return fillCopy(text, values);
}

export const tList = (code: string) => splitCopyList(t(code));

/** Una pieza de la lista con sus variables: un dato que traiga «·» no la parte. */
export const tItem = (code: string, index: number, values: CopyValues) =>
  fillCopy(tList(code)[index], values);
