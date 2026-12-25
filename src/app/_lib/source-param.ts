import { INVENTORY_SOURCE_KINDS, type InventorySourceKind } from "@/modules/inventory";

/** El cargo de Logística con el que se pide material o un espacio, como viaja en el formulario. */
export const sourceParam = ({ kind, id }: { kind: InventorySourceKind; id: string }): string =>
  `${kind}:${id}`;

export function parseSource(
  raw: string,
): { sourceKind: InventorySourceKind; sourceId: string } | null {
  const [kind, id, extra] = raw.split(":");
  const sourceKind = INVENTORY_SOURCE_KINDS.find((value) => value === kind);
  return sourceKind && id && id.length <= 80 && extra === undefined
    ? { sourceKind, sourceId: id }
    : null;
}
