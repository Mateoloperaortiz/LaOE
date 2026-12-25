import { after } from "next/server";
import { actorContext } from "@/app/_lib/actor";
import {
  DOCUMENT_KINDS,
  type GalleryPhoto,
  getGalleryAlbum,
  getGalleryCollection,
  getPublishedDocumentWithArticles,
  HIGHLIGHT,
  listPublishedDocuments,
  searchArticles,
} from "@/modules/content";
import { recordOnboardingEvidence } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { t, tLabels, tList } from "@/shared/copy";
import { mediaUrl } from "@/shared/lib/media";
import {
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

const documents = "/app/normativa",
  photos = "/app/fotos";
export const libraryActions: Record<string, MobileCommand> = {
  "library.search": {
    path: documents,
    async run(_, values) {
      const q = values.q?.trim() ?? "";
      return q ? `${documents}?${new URLSearchParams({ q })}` : documents;
    },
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
        {
          id: "search",
          title: label,
          action: {
            id: "library.search",
            label: t("T-250"),
            values: { q },
            fields: [{ name: "q", label, type: "text" }],
          },
        },
      ],
    },
  ];
  if (q)
    sections.push({
      id: "results",
      title: t("T-391", { q }),
      rows: hits.length
        ? hits.map((h) =>
            link(
              `${documents}/${h.documentId}?articulo=${encodeURIComponent(h.articleKey)}`,
              [
                h.documentTitle,
                h.unitType === "SECTION" ? h.title : t("T-397", { n: h.number ?? "" }),
              ].join(" · "),
              h.headline.replaceAll(HIGHLIGHT.start, "").replaceAll(HIGHLIGHT.end, ""),
            ),
          )
        : [textRow("empty", t("T-392"))],
    });
  const kinds = tLabels("T-394", DOCUMENT_KINDS);
  sections.push({
    id: "documents",
    rows: docs.length
      ? docs.map((d) => ({
          ...link(`${documents}/${d.id}`, d.title, t("T-395", { v: d.version })),
          meta: kinds[d.kind],
        }))
      : [textRow("empty", t("T-393"))],
  });
  return { title: t("T-389"), subtitle: t("T-130"), sections };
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
  const { document, articles } = data,
    base = `${documents}/${id}`,
    selected = url.searchParams.get("articulo") ?? url.hash.slice(1);
  const title = (a: (typeof articles)[number]) =>
    a.unitType === "SECTION"
      ? a.title
      : [t("T-397", { n: a.number ?? "" }), a.title].filter(Boolean).join(" · ");
  const index = articles.findIndex((a) => a.articleKey === selected),
    item = articles[index];
  if (item) {
    const rows: MobileRow[] = [];
    for (const [i, block] of item.blocks.entries()) {
      if (block.type === "text") rows.push(textRow(String(i), block.text));
      if (block.type === "image")
        rows.push({ id: String(i), title: block.alt, image: mediaUrl(block.assetId, 960) });
      if (block.type === "table")
        rows.push(
          ...block.rows.map((r, j) =>
            textRow(
              `table-${i}-${j}`,
              r.map((c, k) => `${block.headers[k] ?? ""}: ${c}`).join("\n"),
            ),
          ),
        );
    }
    if (!rows.length) rows.push(textRow("body", item.body));
    const next = articles[index + 1],
      prev = articles[index - 1],
      [back, forward] = tList("T-258");
    return {
      title: title(item),
      subtitle: document.title,
      sections: [
        { id: item.articleKey, rows },
        {
          id: "navigate",
          ...(url.searchParams.get("indice") === "lateral"
            ? {
                link: { href: base, title: t("T-398") },
                rows: articles
                  .slice(Math.max(0, index - 3), index + 4)
                  .map((article) =>
                    link(
                      `${base}?articulo=${encodeURIComponent(article.articleKey)}`,
                      title(article),
                    ),
                  ),
              }
            : {
                rows: [
                  ...(prev
                    ? [link(`${base}?articulo=${encodeURIComponent(prev.articleKey)}`, back)]
                    : []),
                  link(base, t("T-398")),
                  ...(next
                    ? [link(`${base}?articulo=${encodeURIComponent(next.articleKey)}`, forward)]
                    : []),
                ],
              }),
        },
      ],
    };
  }
  return {
    title: document.title,
    subtitle: t("T-395", { v: document.version }),
    sections: [
      { id: "file", rows: [link(`/api/documentos/${document.id}/pdf`, t("T-396"))] },
      {
        id: "index",
        title: t("T-398"),
        rows: articles.length
          ? articles.map((a) =>
              link(
                `${base}?articulo=${encodeURIComponent(a.articleKey)}`,
                title(a),
                a.pages.length ? t("T-1280", { paginas: a.pages.join(", ") }) : undefined,
              ),
            )
          : [textRow("empty", t("T-1286"))],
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
  const collection = await getGalleryCollection("dias-2026");
  if (!collection)
    return {
      title: t("T-3270"),
      subtitle: t("T-3271"),
      sections: [{ id: "empty", rows: [textRow("empty", t("T-3294"))] }],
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
        rows: collection.featured.length
          ? collection.featured.map(photoRow)
          : [textRow("empty", t("T-3294"))],
      },
      {
        id: "albums",
        title: t("T-3281"),
        rows: collection.albums.map((a) => ({
          ...link(`${photos}/${collection.slug}/${a.slug}`, a.title, a.caption),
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
  const album = await getGalleryAlbum(collectionSlug, slug, { page, pageSize: 48 });
  if (!album) return null;
  const [prev, next] = tList("T-258"),
    base = `${photos}/${collectionSlug}/${slug}?pagina=`;
  return {
    title: album.title,
    album: {
      collectionTitle: album.collectionTitle,
      count: album.photoCount,
      page: album.page,
      pageSize: 48,
    },
    subtitle: [album.caption, t("T-3282", { n: album.photoCount })].filter(Boolean).join(" · "),
    sections: [
      {
        id: "photos",
        rows: album.photos.length ? album.photos.map(photoRow) : [textRow("empty", t("T-3295"))],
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
