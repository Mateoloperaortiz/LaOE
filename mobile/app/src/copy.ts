import texts from "./copy.generated.json";
export function t(code: string, values: Record<string, string | number> = {}): string {
  const text = (texts as Record<string, string>)[code];
  if (text === undefined) throw new Error(`Falta ${code}`);
  return text.replace(/\{([^}]+)\}/g, (match, key: string) => String(values[key.trim()] ?? match));
}
export function tList(code: string) {
  return t(code)
    .split("·")
    .map((item) => item.trim());
}
