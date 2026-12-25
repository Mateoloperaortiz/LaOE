import type { Actor } from "@/modules/identity";
import { FAMILY_ELEMENT } from "@/modules/participation/components/badge-element";
import { tList } from "@/shared/copy";
import { mediaUrl } from "@/shared/lib/media";
import type { MobileField, MobileRow, MobileSection } from "@/shared/mobile-screen";

export type {
  MobileAction,
  MobileField,
  MobileRow,
  MobileScreen,
  MobileSection,
} from "@/shared/mobile-screen";

export type MobileCommand = {
  path: string;
  run(actor: Actor, values: Record<string, string>): Promise<string>;
};

export function link(href: string, title: string, detail?: string): MobileRow {
  return { id: href, href, title, detail };
}

export function textRow(id: string, title: string, detail?: string): MobileRow {
  return { id, title, detail };
}

export function rowsOr(rows: MobileRow[], empty: string): MobileRow[] {
  return rows.length ? rows : [textRow("empty", empty)];
}

export function emptySection(text: string): MobileSection {
  return { id: "empty", rows: [textRow("empty", text)] };
}

export function field(
  name: string,
  label: string,
  type: MobileField["type"] = "text",
  required = true,
): MobileField {
  return { name, label, type, required };
}

export function selectField(
  name: string,
  label: string,
  options: NonNullable<MobileField["options"]>,
): MobileField {
  return { ...field(name, label, "select"), options };
}

type Part = string | number | false | null | undefined;

/** Los datos de una fila en un renglón; lo que falte no deja separador suelto. */
export function dots(...parts: Part[]): string {
  return parts.filter(Boolean).join(" · ");
}

export function lines(...parts: Part[]): string {
  return parts.filter(Boolean).join("\n");
}

export function avatar(photoAssetId: string | null) {
  return { avatar: true, image: photoAssetId ? mediaUrl(photoAssetId, 480) : undefined };
}

export function emblem(
  badge: { family: keyof typeof FAMILY_ELEMENT; level: number },
  unlocked: boolean,
) {
  return { element: FAMILY_ELEMENT[badge.family], level: badge.level, unlocked };
}

/** La ruta con sus filtros; los vacíos no van en la dirección. */
export function filteredPath(path: string, values: Record<string, string>): string {
  const params = new URLSearchParams(Object.entries(values).filter(([, v]) => v));
  return params.size ? `${path}?${params}` : path;
}

/** Anterior y siguiente. Una página más allá del final vuelve a la última. */
export function pageLinks(page: number, pages: number, href: (page: number) => string) {
  const [previous, next] = tList("T-258");
  return [
    ...(page > 1 ? [link(href(Math.min(pages, page - 1)), previous)] : []),
    ...(page < pages ? [link(href(page + 1), next)] : []),
  ];
}
