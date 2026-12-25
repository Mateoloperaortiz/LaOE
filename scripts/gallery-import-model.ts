import { posix } from "node:path";
import { z } from "zod";
import { GALLERY_HASH, GALLERY_SLUG } from "@/modules/content/domain/gallery-pure";

const GALLERY_WIDTHS = [480, 960, 1600, 2400] as const;
export const GALLERY_PREPARATION_VERSION = 1;
const sha256 = z.string().regex(GALLERY_HASH);
const positive = z.number().int().positive();

export class GalleryImportError extends Error {}

const sourceEntrySchema = z.object({
  relativePath: z.string(),
  byteSize: positive,
  mtimeMs: z.number(),
  ctimeMs: z.number(),
  sourceHash: sha256,
});
export type SourceEntry = z.infer<typeof sourceEntrySchema>;

export const sourceIndexSchema = z.object({
  version: z.literal(GALLERY_PREPARATION_VERSION),
  sourceRoot: z.string(),
  complete: z.boolean(),
  entries: z.array(sourceEntrySchema),
});

export const preparedPhotoSchema = z.object({
  version: z.literal(GALLERY_PREPARATION_VERSION),
  sourceHash: sha256,
  sourceByteSize: positive,
  width: positive,
  height: positive,
  variants: z
    .array(
      z.object({
        path: z.string(),
        key: z.string(),
        width: positive,
        height: positive,
        byteSize: positive,
        sha256,
        contentType: z.literal("image/webp"),
      }),
    )
    .min(1),
});
export type PreparedPhoto = z.infer<typeof preparedPhotoSchema>;

const albumSchema = z.object({
  slug: z.string().regex(GALLERY_SLUG),
  title: z.string().min(1),
  caption: z.string(),
  sortOrder: z.number().int().nonnegative(),
  sourceHashes: z.array(sha256),
  coverSourceHash: sha256,
});

export const preparationSchema = z.object({
  version: z.literal(GALLERY_PREPARATION_VERSION),
  sourceRoot: z.string(),
  collection: z.object({
    slug: z.string().regex(GALLERY_SLUG),
    title: z.string().min(1),
    description: z.string(),
  }),
  sourceCount: positive,
  uniqueCount: positive,
  expectedSourceCount: positive.optional(),
  expectedUniqueCount: positive.optional(),
  preparedCount: z.number().int().nonnegative(),
  complete: z.boolean(),
  heroSourceHash: sha256,
  featuredSourceHashes: z.array(sha256),
  albums: z.array(albumSchema).min(1),
});
export type Preparation = z.infer<typeof preparationSchema>;

const albumDefinitions = [
  ["feria", "Feria"],
  ["gap", "GAP"],
  ["the-show", "The Show"],
  ["partidos", "Partidos"],
  ["taller-de-suenos", "Taller de sueños"],
  ["taller-de-carnes", "Taller de carnes"],
  ["totes", "TOTES"],
  ["general", "General"],
  ["carnival", "Carnival"],
  ["the-games", "The Games"],
  ["the-challenge", "The Challenge"],
  ["viernes", "Viernes"],
  ["la-oe-en-dias", "La OE en DÍAS"],
] as const;

function normalized(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function isExcludedGalleryDirectory(name: string): boolean {
  return normalized(name).includes("jugador");
}

export function isGalleryPhotoPath(path: string): boolean {
  return /\.(?:jpe?g|heic|heif|png|webp|avif)$/i.test(path);
}

export function safeRelativePath(path: string): string {
  if (!path || path.includes("\\") || path.startsWith("/") || path.includes("\0")) {
    throw new GalleryImportError("Una ruta del manifiesto no es relativa y segura");
  }
  const clean = posix.normalize(path);
  if (clean === ".." || clean.startsWith("../") || clean === ".") {
    throw new GalleryImportError("Una ruta del manifiesto sale de la carpeta elegida");
  }
  return clean;
}

// El primer patrón que coincide con la carpeta, sin tildes ni mayúsculas, decide el álbum.
const folderAlbums: [RegExp, string][] = [
  [/^oe (?:jueves|viernes)(?:\/|$)/, "la-oe-en-dias"],
  [/dias - viernes\/camara [123](?:\/|$)/, "viernes"],
  [/the show/, "the-show"],
  [/the games/, "the-games"],
  [/the challenge/, "the-challenge"],
  [/carnival/, "carnival"],
  [/taller de suenos/, "taller-de-suenos"],
  [/taller de carnes/, "taller-de-carnes"],
  [/fotos partidos/, "partidos"],
];

function slugFor(folder: string): string {
  const slug = normalized(folder)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "general";
}

/** La procedencia editorial no se convierte en una fecha de captura. */
export function albumForSource(path: string): { slug: string; title: string; sortOrder: number } {
  const parts = safeRelativePath(path).split("/").slice(0, -1);
  if (parts.some(isExcludedGalleryDirectory)) {
    throw new GalleryImportError("Una foto pertenece a una carpeta de jugadores excluida");
  }
  const folders = normalized(parts.join("/"));
  const folder = parts.at(-1) ?? "General";
  const slug = folderAlbums.find(([pattern]) => pattern.test(folders))?.[1] ?? slugFor(folder);
  const position = albumDefinitions.findIndex(([key]) => key === slug);
  return {
    slug,
    title: albumDefinitions[position]?.[1] ?? folder,
    sortOrder: position < 0 ? albumDefinitions.length : position,
  };
}

export function groupGallerySources(entries: SourceEntry[]): Map<string, SourceEntry[]> {
  const grouped = new Map<string, SourceEntry[]>();
  for (const entry of [...entries].sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, "es"),
  )) {
    const copies = grouped.get(entry.sourceHash) ?? [];
    if (copies.some((copy) => copy.byteSize !== entry.byteSize)) {
      throw new GalleryImportError("Un mismo SHA256 aparece con tamaños incompatibles");
    }
    copies.push(entry);
    grouped.set(entry.sourceHash, copies);
  }
  return grouped;
}

export function planGalleryAlbums(entries: SourceEntry[]): Preparation["albums"] {
  const albums = new Map<string, Omit<Preparation["albums"][number], "coverSourceHash">>();
  for (const [hash, copies] of groupGallerySources(entries)) {
    for (const copy of copies) {
      const definition = albumForSource(copy.relativePath);
      const album = albums.get(definition.slug) ?? {
        ...definition,
        caption: "",
        sourceHashes: [],
      };
      if (!album.sourceHashes.includes(hash)) album.sourceHashes.push(hash);
      albums.set(album.slug, album);
    }
  }
  return [...albums.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug))
    .map((album) => ({ ...album, coverSourceHash: album.sourceHashes[0] ?? "" }));
}

export function galleryVariantWidths(width: number): number[] {
  if (!Number.isInteger(width) || width < 1) throw new GalleryImportError("Ancho de foto inválido");
  return [...new Set(GALLERY_WIDTHS.map((target) => Math.min(target, width)))];
}

export function galleryObjectKey(collection: string, hash: string, width: number): string {
  if (!GALLERY_SLUG.test(collection) || !GALLERY_HASH.test(hash)) {
    throw new GalleryImportError("Colección o SHA256 inválidos para una clave privada");
  }
  return `fotos/${collection}/${hash}/w${width}.webp`;
}
