import { isUnder } from "./internal-path";

/** El destino de un menú que contiene la ruta: el más específico. `home` solo se contiene a sí mismo. */
export function activeHref(pathname: string, hrefs: string[], home: string): string | undefined {
  return hrefs
    .filter((href) => pathname === href || (href !== home && isUnder(pathname, href)))
    .sort((a, b) => b.length - a.length)[0];
}
