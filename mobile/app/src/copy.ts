import texts from "./copy.generated.json";

type Values = Record<string, string | number>;

const fill = (text: string, values: Values) =>
  text.replace(/\{([^}]+)\}/g, (match, key: string) => String(values[key.trim()] ?? match));

export function t(code: string, values: Values = {}): string {
  const text = (texts as Record<string, string>)[code];
  if (text === undefined) throw new Error(`Falta ${code}`);
  return fill(text, values);
}
export function tList(code: string) {
  return t(code)
    .split("·")
    .map((item) => item.trim());
}

/** Una pieza de la lista con sus variables: un dato que traiga «·» no la parte. */
export const tItem = (code: string, index: number, values: Values) =>
  fill(tList(code)[index], values);
