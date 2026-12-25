// Las reglas de formato del inventario de textos. Las comparten el catálogo completo (servidor), el
// subconjunto de cliente (ADR-081) y el de la app móvil, así que aquí no entra ninguno de los tres.

export type CopyValues = Record<string, string | number>;

/** Reemplaza las variables `{n}` del texto; una variable sin valor se deja tal cual. */
export function fillCopy(text: string, values: CopyValues): string {
  return text.replace(/\{([a-zA-Zñáéíóú ]+)\}/g, (match, key: string) => {
    const value = values[key.trim()];
    return value === undefined ? match : String(value);
  });
}

/** El texto de una cuenta, con `{n}` en la forma que toque: «1 seleccionada», «3 seleccionadas». */
export function formatCount(count: number, label: { one: string; other: string }): string {
  return fillCopy(count === 1 ? label.one : label.other, { n: count });
}

/** Parte un texto que el inventario marca como lista separada por " · ". */
export function splitCopyList(text: string): string[] {
  return text.split("·").map((item) => item.trim());
}

/** Tupla con un `string` por ítem de la lista: un índice literal fuera de rango no compila. */
export type SplitCopyList<Text extends string> = Text extends `${string}·${infer Rest}`
  ? [string, ...SplitCopyList<Rest>]
  : [string];

/**
 * Las etiquetas de un enum, por valor (ADR-126). No hereda de `Object.prototype`: un valor ajeno,
 * `constructor` incluido, da `undefined` y entra el respaldo de quien lo lee.
 */
export type CopyLabels<Value extends string> = { readonly [Key in Value]: string };

/**
 * Lo que `tLabels` le pide a su enum: ser una tupla con tantos valores como piezas trae la lista.
 * Los largos se comparan en las dos direcciones y sin repartir la unión: con un código en unión el
 * largo es `3 | 4`, y un enum de tres valores no es el par de las dos listas.
 */
export type PairedWithList<
  List extends readonly string[],
  Values extends readonly string[],
> = number extends List["length"]
  ? "tLabels pide el código de la lista como literal: sin él no se conoce su largo"
  : number extends Values["length"]
    ? "tLabels pide el enum como tupla: declaralo `as const`"
    : [Values["length"]] extends [List["length"]]
      ? [List["length"]] extends [Values["length"]]
        ? unknown
        : "la lista y el enum no tienen el mismo largo"
      : "la lista y el enum no tienen el mismo largo";

/**
 * Empareja cada valor con la pieza de su posición: el único sitio que lo hace. Un valor sin pieza
 * queda sin etiqueta; los tipos de `tLabels` no dejan que pase.
 */
export function pairCopyLabels(
  list: readonly string[],
  values: readonly string[],
): Readonly<Record<string, string>> {
  const labels: Record<string, string> = Object.create(null);
  values.forEach((value, index) => {
    const label = list[index];
    if (label !== undefined) {
      labels[value] = label;
    }
  });
  return labels;
}

/**
 * Las etiquetas que un componente de cliente recibió por props. React las entrega heredando de
 * `Object.prototype`; esta copia vuelve a no heredar.
 */
export function labelsFromProps(
  labels: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  return Object.assign(Object.create(null), labels);
}
