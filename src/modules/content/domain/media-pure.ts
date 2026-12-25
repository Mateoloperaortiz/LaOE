import { FULL_VARIANT, widthVariants } from "../media-variants";
import type { MediaVariant, MediaVariants } from "../schema";

// Reglas puras de medios (ADR-022, ADR-033): tipos y tamaños, claves del bucket, variantes.

export const MEDIA_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MEDIA_MIN_BYTES = 5 * 1024;
export const MEDIA_MAX_BYTES = 20 * 1024 * 1024;
/** La foto propia de Mi OE (ADR-034). */
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_KEY_PREFIX = "photos/";
const UPLOAD_KEY_PREFIX = "uploads/";
export const UPLOAD_EXPIRY_SECONDS = 600;

/** Lo que el subidor del navegador necesita saber para validar antes de pedir la firma. */
export const MEDIA_LIMITS = {
  types: Object.keys(MEDIA_TYPES),
  minBytes: MEDIA_MIN_BYTES,
  maxBytes: MEDIA_MAX_BYTES,
} as const;

/** Anchos de las variantes WebP; nunca se agranda el original. */
export const VARIANT_WIDTHS = [480, 960, 1600] as const;

export const UPLOAD_KEY_PATTERN =
  /^(uploads\/\d{4}\/\d{2}\/[a-z0-9]{10,40}|photos\/[a-z0-9]{10,40}\/[a-z0-9]{10,40})\.(jpg|png|webp)$/;

/** "media" es la subida del admin; "photo" la foto propia de un miembro. */
export const UPLOAD_PURPOSES = ["media", "photo"] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

/**
 * Quién autorizó la confirmación (ADR-113). Lo declara quien llama, que es quien conoce la sesión:
 * `ADMIN` confirma medios y su propia foto; `SELF`, cualquier otra persona, solo su foto.
 */
export type UploadScope = { by: "ADMIN" } | { by: "SELF" };

/** El propósito que dice la clave por su prefijo; null si no tiene la forma de una clave de subida. */
export function keyPurpose(key: string): UploadPurpose | null {
  if (typeof key !== "string" || !UPLOAD_KEY_PATTERN.test(key)) {
    return null;
  }
  return key.startsWith(PHOTO_KEY_PREFIX) ? "photo" : "media";
}

function scopeBy(scope: unknown): UploadScope["by"] | null {
  if (typeof scope !== "object" || scope === null) {
    return null;
  }
  const by = (scope as { by?: unknown }).by;
  return by === "ADMIN" || by === "SELF" ? by : null;
}

/**
 * Qué se puede confirmar con esa clave, o null. Decide la clave y no lo que se declara: una foto solo la
 * confirma su dueña, sea quien sea; lo demás es un medio y pide el alcance de ADMIN.
 */
export function confirmablePurpose(input: {
  key: string;
  purpose: unknown;
  scope: unknown;
  personId: string | null;
}): UploadPurpose | null {
  const by = scopeBy(input.scope);
  const purpose = keyPurpose(input.key);
  if (by === null || purpose === null || purpose !== input.purpose) {
    return null;
  }
  if (purpose === "photo") {
    const own = input.personId !== null && input.key.startsWith(photoPrefix(input.personId));
    return own ? purpose : null;
  }
  return by === "ADMIN" ? purpose : null;
}

export function isAllowedType(contentType: string): boolean {
  return contentType in MEDIA_TYPES;
}

export function isAllowedSize(byteSize: number, maxBytes = MEDIA_MAX_BYTES): boolean {
  return Number.isInteger(byteSize) && byteSize >= MEDIA_MIN_BYTES && byteSize <= maxBytes;
}

function extensionOf(contentType: string): string {
  const ext = MEDIA_TYPES[contentType];
  if (!ext) {
    throw new Error(`Tipo no permitido: ${contentType}`);
  }
  return ext;
}

/** `uploads/AAAA/MM/<id>.<ext>`, con el mes de la subida en UTC. */
export function uploadKey(contentType: string, id: string, now = new Date()): string {
  const ext = extensionOf(contentType);
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${UPLOAD_KEY_PREFIX}${year}/${month}/${id}.${ext}`;
}

/** `photos/<personId>/<id>.<ext>`: la foto propia, siempre privada. */
export function photoKey(personId: string, contentType: string, id: string): string {
  return `${photoPrefix(personId)}${id}.${extensionOf(contentType)}`;
}

/** `photos/<personId>/`: bajo este prefijo está toda foto propia de la persona, y nada más. */
export function photoPrefix(personId: string): string {
  return `${PHOTO_KEY_PREFIX}${personId}/`;
}

/** Clave determinista: un reintento sobrescribe la variante en vez de dejar huérfanos. */
export function variantKey(assetId: string, width: number): string {
  return `variants/${assetId}/w${width}.webp`;
}

export function variantName(width: number): string {
  return `w${width}`;
}

/** La misma en la confirmación y en el relleno: un medio no tiene dos procesos pendientes (ADR-114). */
export function mediaProcessDedupeKey(assetId: string): string {
  return `media.process:${assetId}`;
}

/** Anchos a generar para un original: solo los que no lo agrandan. */
export function variantWidthsFor(originalWidth: number): number[] {
  return VARIANT_WIDTHS.filter((width) => width <= originalWidth);
}

/**
 * Lado más largo de la variante completa, en píxeles. Es el de una evidencia de reto, a propósito:
 * codificar entera una imagen de las que el decodificador admite pide varias veces esa memoria.
 */
export const FULL_VARIANT_MAX_SIDE = 2560;

export function fullVariantKey(assetId: string): string {
  return `variants/${assetId}/${FULL_VARIANT}.webp`;
}

/** Las claves de variante que el proceso de un medio puede haber escrito, se conozca o no su fila. */
export function variantKeysFor(assetId: string): string[] {
  return [...VARIANT_WIDTHS.map((width) => variantKey(assetId, width)), fullVariantKey(assetId)];
}

/**
 * Todo lo que un medio puede tener en el bucket, sin repetir (ADR-116). Las variantes de clave
 * determinista pueden existir sin estar en la fila, si el proceso se cayó después de escribirlas.
 */
export function mediaObjectKeys(asset: {
  id: string;
  objectKey: string;
  variants: MediaVariants;
}): string[] {
  return [
    ...new Set([
      asset.objectKey,
      ...Object.values(asset.variants).map((variant) => variant.key),
      ...variantKeysFor(asset.id),
    ]),
  ];
}

/** Una completa anotada en nulo no es una variante: así la cuenta también la consulta del relleno. */
export function hasFullVariant(variants: MediaVariants): boolean {
  return Boolean(variants[FULL_VARIANT]);
}

/**
 * De las de ancho, la más grande que no supere el pedido y, si todas lo superan, la más chica. Sin ancho
 * pedido o sin variantes de ancho, la completa; null si el medio todavía no la tiene.
 */
export function pickVariant(
  variants: MediaVariants,
  requestedWidth: number | null,
): MediaVariant | null {
  const full = variants[FULL_VARIANT] ?? null;
  const ladder = widthVariants(variants);
  if (requestedWidth === null || ladder.length === 0) {
    return full;
  }
  const fitting = ladder.filter((variant) => variant.width <= requestedWidth);
  return fitting.at(-1) ?? ladder[0] ?? full;
}

/** Vigencia de la firma y caché del 302, siempre menor que la firma. */
export const DELIVERY = {
  PUBLIC: { expiresInSeconds: 7 * 24 * 60 * 60, cacheControl: "public, max-age=518400" },
  PRIVATE: { expiresInSeconds: 10 * 60, cacheControl: "private, max-age=300" },
} as const;
