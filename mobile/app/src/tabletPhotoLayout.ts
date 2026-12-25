import type { Row } from "./api";

const gap = 8;
export type PhotoGroup = {
  id: string;
  offset: number;
  tiles: { photo: Row; width: number; height: number }[];
};

/** Packs one justified row at a time so an album can virtualize its thumbnails. */
export function tabletPhotoRows(photos: Row[], width: number): PhotoGroup[] {
  if (width <= 0) return [];
  const targetHeight = width < 850 ? 170 : 205;
  const groups: PhotoGroup[] = [];
  let line: { photo: Row; ratio: number }[] = [];
  let sum = 0;
  let offset = 0;
  function finish() {
    if (!line.length) return;
    const height = Math.min(320, (width - (line.length - 1) * gap) / sum);
    groups.push({
      id: line[0].photo.id,
      offset,
      tiles: line.map(({ photo, ratio }) => ({ photo, width: height * ratio, height })),
    });
    offset += line.length;
    line = [];
    sum = 0;
  }
  for (const photo of photos) {
    if (!photo.image || !photo.href?.startsWith("/api/fotos/")) continue;
    const ratio =
      photo.imageAspectRatio &&
      Number.isFinite(photo.imageAspectRatio) &&
      photo.imageAspectRatio > 0
        ? photo.imageAspectRatio
        : 1.5;
    if (line.length && (sum + ratio) * targetHeight + line.length * gap > width) finish();
    line.push({ photo, ratio });
    sum += ratio;
  }
  finish();
  return groups;
}
