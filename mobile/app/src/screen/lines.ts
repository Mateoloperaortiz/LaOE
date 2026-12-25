import { Platform } from "react-native";
import type { Row, Screen, Section } from "../api";
import { supportsAppleWallet } from "../appleWallet";
import { type CatalogueKind, isTabletCatalogueSection } from "../TabletCatalogue";
import { usesTabletDirectory } from "../TabletDirectory";
import { usesTabletMemberCard } from "../TabletMemberCards";
import { isTabletLinkCollection, tabletLinkRows } from "../tabletPageLayout";
import { type PhotoGroup, tabletPhotoRows } from "../tabletPhotoLayout";
import type { Layout } from "./layout";

export type RowLine = {
  kind: "row";
  key: string;
  section: Section;
  row: Row;
  first: boolean;
  last: boolean;
};
export type Line =
  | RowLine
  | { kind: "section" | "directory" | "member-card"; key: string; section: Section }
  | { kind: "game-hero" | "game-row"; key: string; section: Section; row: Row }
  | { kind: "catalogue"; key: string; section: Section; catalogue: CatalogueKind }
  | { kind: "attendance"; key: string; section: Section; card: Section }
  | { kind: "tablet-links"; key: string; section: Section; rows: Row[] }
  | { kind: "photo-strip"; key: string; section: Section; group: PhotoGroup };

/** Las líneas de la lista; lo que ya pinta la cabecera o la barra lateral no se repite. */
export function screenLines(layout: Layout, screen: Screen | null): Line[] {
  if (!screen || layout.home || layout.agenda) return [];
  const sections = screen.sections.filter((section) => !paintedByHeader(layout, section));
  const attendance = attendanceLine(layout, sections);
  return sections.flatMap((section) => {
    if (section === attendance?.card) return [];
    return section === attendance?.section ? [attendance] : sectionLines(layout, section);
  });
}

/** En una tableta ancha, el escáner y el carnet van en una misma fila. */
function attendanceLine({ page, tabletMain, metrics }: Layout, sections: Section[]) {
  if (!tabletMain || page !== "/app/asistencia" || !metrics.columns) return undefined;
  const cards = sections.filter((section) => usesTabletMemberCard(page, section));
  const section = cards.find(({ id }) => id === "scanner");
  const card = cards.find(({ id }) => id === "card");
  return section && card
    ? ({ kind: "attendance", key: section.id, section, card } as const)
    : undefined;
}

function paintedByHeader(layout: Layout, section: Section) {
  return (
    section === layout.polls ||
    section === layout.reservation ||
    layout.tools.includes(section) ||
    (layout.gallery && ["cover", "featured", "albums", "empty"].includes(section.id))
  );
}

function sectionLines(layout: Layout, section: Section): Line[] {
  const { page, tabletMain, games, innerWidth } = layout;
  const { id } = section;
  if (layout.album && id === "photos")
    return tabletPhotoRows(section.rows, innerWidth).map((group) => ({
      kind: "photo-strip",
      key: `strip-${group.id}`,
      section,
      group,
    }));
  if (layout.memberCards && usesTabletMemberCard(page, section))
    return [{ kind: "member-card", key: id, section }];
  if (tabletMain && usesTabletDirectory(page, section))
    return [{ kind: "directory", key: id, section }];
  const catalogue = games ? "games" : page === "/app/yo" ? "profile" : null;
  if (tabletMain && catalogue && isTabletCatalogueSection(catalogue, section))
    return [{ kind: "catalogue", key: id, section, catalogue }];

  const heading: Line[] =
    (section.title || id === "scanner" || id === "native-push") && !(games && id === "color")
      ? [{ kind: "section", key: `${id}-header`, section }]
      : [];
  const rows = id === "wallet" ? section.rows.filter(worksOnThisPhone) : section.rows;
  if (tabletMain && isTabletLinkCollection(section))
    return [
      ...heading,
      ...tabletLinkRows(rows, innerWidth, layout.fontScale).map(
        (group): Line => ({
          kind: "tablet-links",
          key: `${id}/links/${group[0].id}`,
          section,
          rows: group,
        }),
      ),
    ];
  return [
    ...heading,
    ...rows.map((row, i): Line => {
      const line = { key: `${id}/${row.id}`, section, row };
      if (games && row.href && id === "color") return { kind: "game-hero", ...line };
      if (games && row.href && id === "catalogue") return { kind: "game-row", ...line };
      return { kind: "row", ...line, first: i === 0, last: i === rows.length - 1 };
    }),
  ];
}

function worksOnThisPhone({ href }: Row) {
  if (href === "/api/wallet/apple") return supportsAppleWallet();
  return href !== "/api/wallet/google" || Platform.OS === "android";
}
