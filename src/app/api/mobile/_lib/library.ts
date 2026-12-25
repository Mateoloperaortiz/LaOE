import { after } from "next/server";
import { actorContext } from "@/app/_lib/actor";
import {
  type ArticleRow,
  CURRENT_GALLERY_COLLECTION,
  DOCUMENT_KINDS,
  type GalleryPhoto,
  getGalleryAlbum,
  getGalleryCollection,
  getPublishedDocumentWithArticles,
  HIGHLIGHT,
  listPublishedDocuments,
  searchArticles,
} from "@/modules/content";
import { unitTitle } from "@/modules/content/components/DocumentReader";
import { recordOnboardingEvidence } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { t, tLabels, tList } from "@/shared/copy";
import { mediaUrl } from "@/shared/lib/media";
import {
  actionRow,
  dots,
  emptySection,
  filteredPath,
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";

const documentsPath = "/app/normativa";
const photosPath = "/app/fotos";
export const libraryCommands: Record<string, MobileCommand> = {
  "library.search": {
    path: documentsPath,
    run: async (_, values) => filteredPath(documentsPath, { q: values.q?.trim() ?? "" }),
  },
};
export async function libraryScreen(url: URL): Promise<MobileScreen> {
  const q = url.searchParams.get("q")?.trim() ?? "";
  const [docs, hits] = await Promise.all([listPublishedDocuments(), q ? searchArticles(q) : []]);
  const label = t("T-390");
  const sections: MobileSection[] = [
    {
      id: "search",
      rows: [
        actionRow("search", label, {
          id: "library.search",
          label: t("T-250"),
          values: { q },
          fields: [{ name: "q", label, type: "text" }],
        }),
      ],
    },
  ];
  if (q)
    sections.push({
      id: "results",
      title: t("T-391", { q }),
      rows: rowsOr(
        hits.map((h) =>
          link(
            `${documentsPath}/${h.documentId}?articulo=${encodeURIComponent(h.articleKey)}`,
            `${h.documentTitle} · ${h.unitType === "SECTION" ? h.title : t("T-397", { n: h.number ?? "" })}`,
            h.headline.replaceAll(HIGHLIGHT.start, "").replaceAll(HIGHLIGHT.end, ""),
          ),
        ),
        t("T-392"),
      ),
    });
  const kinds = tLabels("T-394", DOCUMENT_KINDS);
  sections.push({
    id: "documents",
    rows: rowsOr(
      docs.map((d) => ({
        ...link(`${documentsPath}/${d.id}`, d.title, t("T-395", { v: d.version })),
        meta: kinds[d.kind],
      })),
      t("T-393"),
    ),
  });
  return { title: t("T-389"), subtitle: t("T-130"), sections };
}

function articleRows(item: ArticleRow): MobileRow[] {
  const rows = item.blocks.flatMap((block, i): MobileRow[] => {
    if (block.type === "text") return [textRow(String(i), block.text)];
    if (block.type === "image")
      return [{ id: String(i), title: block.alt, image: mediaUrl(block.assetId, 960) }];
    return block.rows.map((cells, j) =>
      textRow(
        `table-${i}-${j}`,
        cells.map((cell, k) => `${block.headers[k] ?? ""}: ${cell}`).join("\n"),
      ),
    );
  });
  return rows.length ? rows : [textRow("body", item.body)];
}

export async function documentScreen(
  actor: Actor,
  id: string,
  url: URL,
): Promise<MobileScreen | null> {
  const data = await getPublishedDocumentWithArticles(id);
  if (!data) return null;
  const who = await actorContext(actor);
  after(() => recordOnboardingEvidence(who.personId, "NORMATIVA_READ", who.ip));
  const { document, articles } = data;
  const base = `${documentsPath}/${id}`;
  const selected = url.searchParams.get("articulo") ?? url.hash.slice(1);
  const hrefOf = (a: ArticleRow) => `${base}?articulo=${encodeURIComponent(a.articleKey)}`;
  const index = articles.findIndex((a) => a.articleKey === selected);
  const item = articles[index];
  const prev = articles[index - 1];
  const next = articles[index + 1];
  const [back, forward] = tList("T-258");
  if (item)
    return {
      title: unitTitle(item),
      subtitle: document.title,
      sections: [
        { id: item.articleKey, rows: articleRows(item) },
        url.searchParams.get("indice") === "lateral"
          ? {
              id: "navigate",
              link: { href: base, title: t("T-398") },
              rows: articles
                .slice(Math.max(0, index - 3), index + 4)
                .map((a) => link(hrefOf(a), unitTitle(a))),
            }
          : {
              id: "navigate",
              rows: [
                ...(prev ? [link(hrefOf(prev), back)] : []),
                link(base, t("T-398")),
                ...(next ? [link(hrefOf(next), forward)] : []),
              ],
            },
      ],
    };
  return {
    title: document.title,
    subtitle: t("T-395", { v: document.version }),
    sections: [
      { id: "file", rows: [link(`/api/documentos/${document.id}/pdf`, t("T-396"))] },
      {
        id: "index",
        title: t("T-398"),
        rows: rowsOr(
          articles.map((a) =>
            link(
              hrefOf(a),
              unitTitle(a),
              a.pages.length ? t("T-1280", { paginas: a.pages.join(", ") }) : undefined,
            ),
          ),
          t("T-1286"),
        ),
      },
    ],
  };
}
function photoRow(photo: GalleryPhoto): MobileRow {
  const file = `/api/fotos/${photo.id}`;
  return {
    id: photo.id,
    title: photo.alt,
    image: `${file}?w=480`,
    imageAspectRatio: photo.width / photo.height,
    href: file,
  };
}
export async function galleryScreen(): Promise<MobileScreen> {
  const collection = await getGalleryCollection(CURRENT_GALLERY_COLLECTION);
  if (!collection)
    return {
      title: t("T-3270"),
      subtitle: t("T-3271"),
      sections: [emptySection(t("T-3294"))],
    };
  return {
    title: t("T-3270"),
    subtitle: t("T-3271"),
    sections: [
      {
        id: "cover",
        style: "feature",
        rows: [
          {
            id: collection.id,
            title: collection.title,
            detail: collection.description || t("T-3272"),
            image: collection.hero ? `/api/fotos/${collection.hero.id}?w=960` : undefined,
          },
        ],
      },
      {
        id: "featured",
        title: t("T-3276"),
        rows: rowsOr(collection.featured.map(photoRow), t("T-3294")),
      },
      {
        id: "albums",
        title: t("T-3281"),
        rows: collection.albums.map((a) => ({
          ...link(`${photosPath}/${collection.slug}/${a.slug}`, a.title, a.caption),
          image: a.cover ? `/api/fotos/${a.cover.id}?w=480` : undefined,
          meta: t("T-3282", { n: a.photoCount }),
        })),
      },
    ],
  };
}
export async function albumScreen(
  collectionSlug: string,
  slug: string,
  url: URL,
): Promise<MobileScreen | null> {
  const page = Number(url.searchParams.get("pagina") ?? "1");
  const album = await getGalleryAlbum(collectionSlug, slug, { page });
  if (!album) return null;
  const [prev, next] = tList("T-258");
  const base = `${photosPath}/${collectionSlug}/${slug}?pagina=`;
  return {
    title: album.title,
    album: {
      collectionTitle: album.collectionTitle,
      count: album.photoCount,
      page: album.page,
      pageSize: album.pageSize,
    },
    subtitle: dots(album.caption, t("T-3282", { n: album.photoCount })),
    sections: [
      {
        id: "photos",
        rows: rowsOr(album.photos.map(photoRow), t("T-3295")),
      },
      {
        id: "navigation",
        rows: [
          ...(album.page > 1 ? [link(base + (album.page - 1), prev)] : []),
          ...(album.page < album.totalPages ? [link(base + (album.page + 1), next)] : []),
        ],
      },
    ],
  };
}
