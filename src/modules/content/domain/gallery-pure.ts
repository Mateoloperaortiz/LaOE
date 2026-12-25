import type { MediaVariant, MediaVariants } from "../schema";

export interface GalleryPhoto {
  id: string;
  width: number;
  height: number;
  alt: string;
  widths: number[];
}

export interface GalleryAlbum {
  id: string;
  slug: string;
  title: string;
  caption: string;
  cover: GalleryPhoto | null;
  photoCount: number;
}

export interface GalleryCollectionView {
  id: string;
  slug: string;
  title: string;
  description: string;
  hero: GalleryPhoto | null;
  albums: GalleryAlbum[];
  featured: GalleryPhoto[];
}

export interface GalleryAlbumPage extends GalleryAlbum {
  collectionSlug: string;
  collectionTitle: string;
  photos: GalleryPhoto[];
  page: number;
  pageSize: number;
  totalPages: number;
}

export const GALLERY_HASH = /^[a-f0-9]{64}$/;
export const GALLERY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GALLERY_WIDTHS = [480, 960, 1600, 2400];

/** Los anchos en que se guarda una foto, de menor a mayor: ninguno pasa del original. */
export function galleryWidths(originalWidth: number): number[] {
  return [...new Set(GALLERY_WIDTHS.map((width) => Math.min(width, originalWidth)))];
}

export const galleryKey = (collectionSlug: string, sourceHash: string, width: number) =>
  `fotos/${collectionSlug}/${sourceHash}/w${width}.webp`;

function positiveOr(fallback: number, value: number | undefined, max: number): number {
  return value !== undefined && Number.isSafeInteger(value) && value > 0
    ? Math.min(value, max)
    : fallback;
}

export function galleryPagination(options: { page?: number; pageSize?: number } = {}) {
  return {
    page: positiveOr(1, options.page, 1_000_000),
    pageSize: positiveOr(48, options.pageSize, 96),
  };
}

/** Siempre una copia WebP preparada; ni el original ni una URL del bucket salen a la vista. */
export function galleryVariant(variants: MediaVariants, width: number | null): MediaVariant | null {
  const ordered = Object.values(variants).sort((a, b) => a.width - b.width);
  const largest = ordered.at(-1) ?? null;
  return width === null ? largest : (ordered.find((item) => item.width >= width) ?? largest);
}

export function validGalleryVariants(
  variants: MediaVariants,
  sourceHash: string,
  collectionSlug: string,
  width: number,
  height: number,
): boolean {
  const entries = Object.entries(variants);
  const expected = galleryWidths(width);
  return (
    entries.length > 0 &&
    entries.length <= GALLERY_WIDTHS.length &&
    entries.every(
      ([name, variant]) =>
        expected.includes(variant.width) &&
        name === `w${variant.width}` &&
        variant.key === galleryKey(collectionSlug, sourceHash, variant.width) &&
        variant.contentType === "image/webp" &&
        Number.isSafeInteger(variant.width) &&
        variant.width > 0 &&
        Number.isSafeInteger(variant.height) &&
        variant.height > 0 &&
        Math.abs(variant.height - Math.round((height * variant.width) / width)) <= 1 &&
        Number.isSafeInteger(variant.byteSize) &&
        variant.byteSize > 0 &&
        variant.byteSize <= 20 * 1024 * 1024,
    ) &&
    entries.some(([, variant]) => variant.width === expected.at(-1))
  );
}

export function galleryPhotoView(photo: {
  id: string;
  width: number;
  height: number;
  alt: string;
  variants: MediaVariants;
}): GalleryPhoto {
  return {
    id: photo.id,
    width: photo.width,
    height: photo.height,
    alt: photo.alt,
    widths: Object.values(photo.variants)
      .map((variant) => variant.width)
      .sort((a, b) => a - b),
  };
}
