import { readFile, realpath, rm } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { closeDb } from "@/db/client";
import { getEnv } from "@/env";
import {
  configureGalleryCollectionAs,
  findGalleryPhotoForImportAs,
  getGalleryAlbum,
  getGalleryCollection,
  publishGalleryCollectionAs,
  registerGalleryPhotoAs,
  upsertGalleryAlbumAs,
  upsertGalleryCollectionAs,
} from "@/modules/content";
import { listPermissionsFor } from "@/modules/identity";
import { getMembershipRef, getPersonRecord } from "@/modules/people";
import { headObject, putObject } from "@/shared/adapters/storage";
import {
  GALLERY_PREPARATION_VERSION,
  GalleryImportError,
  galleryObjectKey,
  galleryVariantWidths,
  groupGallerySources,
  isExcludedGalleryDirectory,
  isGalleryPhotoPath,
  type Preparation,
  type PreparedPhoto,
  planGalleryAlbums,
  preparationSchema,
  type SourceEntry,
  safeRelativePath,
  sourceIndexSchema,
} from "./gallery-import-model";
import {
  failedWith,
  galleryHash,
  IMAGE_OPTIONS,
  isInRepository,
  optionalGalleryJson,
  readGalleryJson,
  readPreparedGalleryPhoto,
  writeGalleryJson,
  writeLock,
} from "./gallery-import-prepare";

export interface ImportGalleryOptions {
  output: string;
  actorId: string;
  targetOrigin: string;
  publish: boolean;
  concurrency: number;
  verifyOnly?: boolean;
}

const progressSchema = z.object({
  version: z.literal(GALLERY_PREPARATION_VERSION),
  targetHash: z.string().regex(/^[a-f0-9]{64}$/),
  planHash: z.string().regex(/^[a-f0-9]{64}$/),
  collectionId: z.string(),
  registered: z.record(z.string(), z.string()),
  configured: z.boolean(),
  published: z.boolean(),
  updatedAt: z.string(),
});
type ImportProgress = z.infer<typeof progressSchema>;
type ImportActor = Awaited<ReturnType<typeof requireImportActor>>;
type RemoteVariants = Parameters<typeof registerGalleryPhotoAs>[1]["variants"];
type AlbumPlace = { slug: string; title: string; sortOrder: number };
type ExistingPhoto = Awaited<ReturnType<typeof findGalleryPhotoForImportAs>>;
const remoteVariantsSchema = z.record(
  z.string(),
  z.object({
    key: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    byteSize: z.number().int().positive(),
    contentType: z.literal("image/webp"),
  }),
);

/** No se imprime ni se guarda ninguna credencial del destino en el checkpoint. */
export function galleryTargetHash(
  targetOrigin: string,
  environment: { APP_URL: string; DATABASE_URL: string; S3_ENDPOINT: string; S3_BUCKET: string },
): string {
  let origin: URL;
  try {
    origin = new URL(targetOrigin);
  } catch {
    throw new GalleryImportError("El destino debe ser un origen web explícito");
  }
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.origin !== targetOrigin ||
    new URL(environment.APP_URL).origin !== targetOrigin
  ) {
    throw new GalleryImportError("El origen elegido no coincide con APP_URL del entorno cargado");
  }
  return galleryHash(
    Buffer.from(
      JSON.stringify([
        targetOrigin,
        environment.DATABASE_URL,
        environment.S3_ENDPOINT,
        environment.S3_BUCKET,
      ]),
    ),
  );
}

function coversInventory(plan: Preparation, entries: SourceEntry[], uniqueCount: number): boolean {
  return (
    plan.complete &&
    plan.preparedCount === plan.uniqueCount &&
    plan.sourceCount === entries.length &&
    plan.uniqueCount === uniqueCount &&
    (plan.expectedSourceCount ?? entries.length) === entries.length &&
    (plan.expectedUniqueCount ?? uniqueCount) === uniqueCount &&
    new Set(entries.map((entry) => entry.relativePath)).size === entries.length
  );
}

function isIncludedPath(relativePath: string): boolean {
  const path = safeRelativePath(relativePath);
  return (
    path === relativePath &&
    isGalleryPhotoPath(path) &&
    !path.split("/").some((part) => part.startsWith(".") || isExcludedGalleryDirectory(part))
  );
}

function selectionIsValid(plan: Preparation, hashes: ReadonlyMap<string, unknown>): boolean {
  const featured = plan.featuredSourceHashes;
  return (
    new Set(plan.albums.map((album) => album.slug)).size === plan.albums.length &&
    hashes.has(plan.heroSourceHash) &&
    featured.length <= 96 &&
    new Set(featured).size === featured.length &&
    featured.every((hash) => hashes.has(hash))
  );
}

function sameAlbumPhotos(
  album: Preparation["albums"][number],
  expected: Preparation["albums"][number] | undefined,
): boolean {
  const hashes = new Set(album.sourceHashes);
  return (
    expected !== undefined &&
    hashes.size === album.sourceHashes.length &&
    hashes.size === expected.sourceHashes.length &&
    expected.sourceHashes.every((hash) => hashes.has(hash)) &&
    hashes.has(album.coverSourceHash)
  );
}

/** El plan completo debe concordar con el inventario, también después de una reanudación. */
export function validateGalleryImportPlan(plan: Preparation, entries: SourceEntry[]): void {
  const groups = groupGallerySources(entries);
  if (!coversInventory(plan, entries, groups.size)) {
    throw new GalleryImportError(
      "El manifiesto no acredita una preparación completa del inventario",
    );
  }
  if (!entries.every((entry) => isIncludedPath(entry.relativePath))) {
    throw new GalleryImportError("El inventario contiene una ruta excluida o insegura");
  }
  const expectedAlbums = planGalleryAlbums(entries);
  if (plan.albums.length !== expectedAlbums.length || !selectionIsValid(plan, groups)) {
    throw new GalleryImportError("Los álbumes o la selección no coinciden con el inventario");
  }
  for (const album of plan.albums) {
    if (
      !sameAlbumPhotos(
        album,
        expectedAlbums.find((item) => item.slug === album.slug),
      )
    ) {
      throw new GalleryImportError("Una pertenencia o portada no coincide con su álbum");
    }
  }
}

async function requireImportActor(personId: string) {
  const [person, membership, permissions] = await Promise.all([
    getPersonRecord(personId),
    getMembershipRef(personId),
    listPermissionsFor(personId),
  ]);
  if (
    !person ||
    person.anonymizedAt !== null ||
    !membership ||
    !["ACTIVE", "HONORARY"].includes(membership.status) ||
    !permissions.some(
      (permission) => permission.code === "ADMIN" && permission.committeeId === null,
    )
  ) {
    throw new GalleryImportError("La carga requiere una persona vigente con permiso ADMIN");
  }
  return { personId, ip: null, isAdmin: true, membershipStatus: membership.status };
}

/** Si una copia es un WebP sin metadatos, con las medidas del manifiesto y la proporción del original. */
async function isCleanWebp(
  path: string,
  variant: PreparedPhoto["variants"][number],
  photo: PreparedPhoto,
): Promise<boolean> {
  const metadata = await sharp(await readFile(path), IMAGE_OPTIONS).metadata();
  const height = Math.round((photo.height * variant.width) / photo.width);
  return (
    variant.byteSize <= 20 * 1024 * 1024 &&
    metadata.format === "webp" &&
    metadata.width === variant.width &&
    metadata.height === variant.height &&
    Math.abs(variant.height - height) <= 1 &&
    !(metadata.exif || metadata.xmp || metadata.iptc) &&
    (metadata.orientation ?? 1) === 1
  );
}

export async function validatePreparedGalleryPhoto(
  output: string,
  entry: SourceEntry,
  collectionSlug: string,
): Promise<PreparedPhoto> {
  output = await realpath(output);
  const photo = await readPreparedGalleryPhoto(output, entry.sourceHash);
  const folder = resolve(output, "photos", entry.sourceHash);
  const widths = new Set(galleryVariantWidths(photo.width));
  if (
    photo.sourceByteSize !== entry.byteSize ||
    photo.variants.length !== widths.size ||
    new Set(photo.variants.map((variant) => variant.width)).size !== widths.size
  ) {
    throw new GalleryImportError("Las variantes no cubren todas las resoluciones del original");
  }
  for (const variant of photo.variants) {
    const path = await realpath(resolve(output, variant.path));
    if (!path.startsWith(`${folder}${sep}`)) {
      throw new GalleryImportError("Una variante resuelve fuera de su carpeta privada");
    }
    if (
      !(await isCleanWebp(path, variant, photo)) ||
      !widths.has(variant.width) ||
      variant.key !== galleryObjectKey(collectionSlug, entry.sourceHash, variant.width)
    ) {
      throw new GalleryImportError(
        "Una copia no es WebP saneada o no coincide con sus dimensiones",
      );
    }
  }
  return photo;
}

async function lockImport(path: string): Promise<void> {
  try {
    await writeLock(path);
  } catch (error) {
    if (!failedWith(error, "EEXIST")) throw error;
    const pid = Number(await readFile(path, "utf8"));
    if (!Number.isSafeInteger(pid) || pid < 1)
      throw new GalleryImportError("El bloqueo de importación no es válido");
    try {
      process.kill(pid, 0);
    } catch (failure) {
      if (!failedWith(failure, "ESRCH")) throw failure;
      await rm(path);
      await writeLock(path);
      return;
    }
    throw new GalleryImportError("Hay otra carga activa para este destino");
  }
}

/** Detiene nuevas fotos tras el primer fallo y espera las escrituras que ya empezaron. */
async function importBatch<T>(
  items: readonly T[],
  concurrency: number,
  action: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  let failure: unknown;
  let failed = false;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (!failed) {
        const item = items[cursor++];
        if (item === undefined) return;
        try {
          await action(item);
        } catch (error) {
          failed = true;
          failure ??= error;
        }
      }
    }),
  );
  if (failed) throw failure;
}

/** Recorre las fotos en lotes de 25: el ADMIN y su membresía se reconsultan al abrir cada uno. */
async function eachPhoto(
  options: ImportGalleryOptions,
  photos: PreparedPhoto[],
  doneLabel: string,
  action: (photo: PreparedPhoto, actor: ImportActor) => Promise<void>,
): Promise<void> {
  for (let offset = 0; offset < photos.length; offset += 25) {
    const actor = await requireImportActor(options.actorId);
    await importBatch(photos.slice(offset, offset + 25), options.concurrency, (photo) =>
      action(photo, actor),
    );
    process.stdout.write(
      `${doneLabel}: ${Math.min(offset + 25, photos.length)}/${photos.length}.\n`,
    );
  }
}

async function isStored(key: string, byteSize: number): Promise<boolean> {
  const object = await headObject(key);
  return object?.contentType === "image/webp" && object.byteSize === byteSize;
}

function localVariantsFor(photo: PreparedPhoto): RemoteVariants {
  return Object.fromEntries(
    photo.variants.map(({ path: _path, sha256: _hash, ...variant }) => [
      `w${variant.width}`,
      variant,
    ]),
  );
}

function remoteVariantsFor(photo: PreparedPhoto, existing: ExistingPhoto): RemoteVariants {
  const parsed = remoteVariantsSchema.safeParse(existing?.variants ?? localVariantsFor(photo));
  if (!parsed.success) {
    throw new GalleryImportError("Las variantes remotas no cumplen el contrato de WebP privadas");
  }
  const variants: RemoteVariants = parsed.data;
  if (
    (existing && (existing.width !== photo.width || existing.height !== photo.height)) ||
    Object.keys(variants).length !== photo.variants.length
  ) {
    throw new GalleryImportError("La foto remota tiene dimensiones o resoluciones incompatibles");
  }
  for (const [name, variant] of Object.entries(variants)) {
    const local = photo.variants.find((item) => name === `w${item.width}`);
    if (
      !local ||
      local.width !== variant.width ||
      local.height !== variant.height ||
      local.byteSize !== variant.byteSize ||
      variant.contentType !== "image/webp" ||
      !new RegExp(`^fotos/[a-z0-9-]+/${photo.sourceHash}/w${local.width}\\.webp$`).test(variant.key)
    ) {
      throw new GalleryImportError(
        "Las variantes remotas no concuerdan con las copias verificadas",
      );
    }
  }
  return variants;
}

function alreadyRegistered(
  existing: ExistingPhoto,
  photo: PreparedPhoto,
  alt: string,
  albums: { slug: string; sortOrder: number }[],
): existing is NonNullable<ExistingPhoto> {
  if (
    !existing ||
    existing.alt !== alt ||
    existing.width !== photo.width ||
    existing.height !== photo.height ||
    !existing.albums ||
    existing.albums.length !== albums.length
  )
    return false;
  const expectedAlbums = new Map(albums.map((album) => [album.slug, album.sortOrder]));
  if (
    new Set(existing.albums.map((album) => album.slug)).size !== albums.length ||
    existing.albums.some((album) => expectedAlbums.get(album.slug) !== album.sortOrder)
  )
    return false;
  const local = localVariantsFor(photo);
  if (Object.keys(existing.variants).length !== Object.keys(local).length) return false;
  return Object.entries(local).every(([name, expected]) => {
    const stored = existing.variants[name];
    return (
      stored !== undefined &&
      stored.key === expected.key &&
      stored.width === expected.width &&
      stored.height === expected.height &&
      stored.byteSize === expected.byteSize &&
      stored.contentType === expected.contentType
    );
  });
}

async function uploadVariant(
  output: string,
  key: string,
  local: PreparedPhoto["variants"][number],
): Promise<void> {
  const bytes = await readFile(resolve(output, local.path));
  if (bytes.length !== local.byteSize || galleryHash(bytes) !== local.sha256) {
    throw new GalleryImportError("Una copia preparada cambió antes de subirla");
  }
  await putObject(key, bytes, "image/webp");
  if (!(await isStored(key, bytes.length))) {
    throw new GalleryImportError("El bucket no confirmó la variante subida");
  }
}

async function importPhoto(
  actor: ImportActor,
  output: string,
  photo: PreparedPhoto,
  collection: { id: string; title: string },
  albums: AlbumPlace[],
): Promise<string> {
  const existing = await findGalleryPhotoForImportAs(actor, photo.sourceHash, collection.id);
  const variants = remoteVariantsFor(photo, existing);
  for (const variant of Object.values(variants)) {
    const local = photo.variants.find((item) => item.width === variant.width);
    if (!local) throw new GalleryImportError("Falta una variante local verificada");
    if (!existing || !(await isStored(variant.key, local.byteSize))) {
      await uploadVariant(output, variant.key, local);
    }
  }
  const primary = albums[0];
  if (!primary) throw new GalleryImportError("Una foto no pertenece a ningún álbum");
  const alt = `${collection.title} · ${primary.title} · ${primary.sortOrder + 1}`;
  const relations = albums.map(({ slug, sortOrder }) => ({ slug, sortOrder }));
  // Se compara el estado vivo completo, después de confirmar o reparar todos sus objetos.
  if (alreadyRegistered(existing, photo, alt, relations)) return existing.id;
  const saved = await registerGalleryPhotoAs(actor, {
    collectionId: collection.id,
    sourceHash: photo.sourceHash,
    width: photo.width,
    height: photo.height,
    alt,
    variants,
    albums: relations,
  });
  return saved.id;
}

type PublishedAlbum = NonNullable<
  Awaited<ReturnType<typeof getGalleryCollection>>
>["albums"][number];
type PhotoIds = ReadonlyMap<string, string>;

/** Si las fotos publicadas son las de esos SHA256, en el mismo orden. */
function samePhotos(photos: { id: string }[], hashes: string[], ids: PhotoIds): boolean {
  return (
    JSON.stringify(photos.map((photo) => photo.id)) ===
    JSON.stringify(hashes.map((hash) => ids.get(hash)))
  );
}

/** El id publicado de cada foto del inventario, con sus objetos comprobados en el bucket. */
async function verifyPhotos(
  options: ImportGalleryOptions,
  photos: Map<string, PreparedPhoto>,
): Promise<PhotoIds> {
  const ids = new Map<string, string>();
  const label = "Fotos comprobadas sin escritura";
  await eachPhoto(options, [...photos.values()], label, async (photo, actor) => {
    const existing = await findGalleryPhotoForImportAs(actor, photo.sourceHash);
    if (!existing)
      throw new GalleryImportError("Una foto del inventario no está registrada en destino");
    for (const variant of Object.values(remoteVariantsFor(photo, existing))) {
      if (!(await isStored(variant.key, variant.byteSize))) {
        throw new GalleryImportError(
          "Una variante remota está ausente o no coincide con el inventario",
        );
      }
    }
    ids.set(photo.sourceHash, existing.id);
  });
  return ids;
}

async function verifyAlbum(
  options: ImportGalleryOptions,
  collectionSlug: string,
  album: PublishedAlbum | undefined,
  expected: Preparation["albums"][number],
  ids: PhotoIds,
): Promise<void> {
  const hashes = expected.sourceHashes;
  if (
    !album ||
    album.title !== expected.title ||
    album.caption !== expected.caption ||
    album.cover?.id !== ids.get(expected.coverSourceHash) ||
    album.photoCount !== hashes.length
  ) {
    throw new GalleryImportError("Un álbum publicado no coincide con el inventario");
  }
  const pageSize = 96;
  const totalPages = Math.ceil(hashes.length / pageSize);
  for (let page = 1; page <= totalPages; page++) {
    await requireImportActor(options.actorId);
    const view = await getGalleryAlbum(collectionSlug, expected.slug, { page, pageSize });
    if (
      !view ||
      view.page !== page ||
      view.pageSize !== pageSize ||
      view.totalPages !== totalPages ||
      view.photoCount !== hashes.length ||
      !samePhotos(view.photos, hashes.slice((page - 1) * pageSize, page * pageSize), ids)
    ) {
      throw new GalleryImportError(
        "La paginación o las pertenencias de un álbum no coinciden con el plan",
      );
    }
  }
}

async function verifyGallery(
  options: ImportGalleryOptions,
  plan: Preparation,
  photos: Map<string, PreparedPhoto>,
): Promise<void> {
  const ids = await verifyPhotos(options, photos);
  await requireImportActor(options.actorId);
  const collection = await getGalleryCollection(plan.collection.slug);
  if (
    !collection ||
    collection.title !== plan.collection.title ||
    collection.description !== plan.collection.description ||
    collection.hero?.id !== ids.get(plan.heroSourceHash) ||
    collection.albums.length !== plan.albums.length ||
    !samePhotos(collection.featured, plan.featuredSourceHashes, ids)
  ) {
    throw new GalleryImportError(
      "La colección publicada o su selección no coincide con el manifiesto",
    );
  }
  for (const expected of plan.albums) {
    const album = collection.albums.find((item) => item.slug === expected.slug);
    await verifyAlbum(options, plan.collection.slug, album, expected, ids);
  }
  process.stdout.write(
    `Verificación completa: ${plan.uniqueCount} fotos y ${plan.albums.length} álbumes publicados; no se modificó la base ni el bucket.\n`,
  );
}

async function readPreparation(
  output: string,
): Promise<{ plan: Preparation; entries: SourceEntry[] }> {
  const plan = await readGalleryJson(join(output, "manifest.json"), preparationSchema);
  const index = await readGalleryJson(join(output, "source-index.json"), sourceIndexSchema);
  if (!index.complete || index.sourceRoot !== plan.sourceRoot)
    throw new GalleryImportError(
      "El índice del origen no está completo o pertenece a otra carpeta",
    );
  validateGalleryImportPlan(plan, index.entries);
  return { plan, entries: index.entries };
}

/** Abre el checkpoint del destino y devuelve cómo guardar en él cada cambio, uno detrás de otro. */
async function openCheckpoint(path: string, targetHash: string, plan: Preparation) {
  const planHash = galleryHash(Buffer.from(JSON.stringify(plan)));
  const previous = await optionalGalleryJson(path, progressSchema);
  if (previous && (previous.targetHash !== targetHash || previous.planHash !== planHash)) {
    throw new GalleryImportError("El checkpoint remoto pertenece a otro destino o plan");
  }
  const progress: ImportProgress = previous ?? {
    version: GALLERY_PREPARATION_VERSION,
    targetHash,
    planHash,
    collectionId: "",
    registered: {},
    configured: false,
    published: false,
    updatedAt: now(),
  };
  let writes = Promise.resolve();
  const save = (change: Partial<ImportProgress>) => {
    Object.assign(progress, change);
    writes = writes.then(() => writeGalleryJson(path, progress));
    return writes;
  };
  return { registered: progress.registered, save };
}

function now(): string {
  return new Date().toISOString();
}

async function verifyLocalCopies(
  output: string,
  plan: Preparation,
  entries: SourceEntry[],
): Promise<Map<string, PreparedPhoto>> {
  const photos = new Map<string, PreparedPhoto>();
  const groups = groupGallerySources(entries);
  process.stdout.write(`Verificación de copias locales: ${groups.size} fotos únicas.\n`);
  for (const [hash, copies] of groups) {
    const source = copies[0];
    if (!source) throw new GalleryImportError("Una foto del inventario no tiene origen");
    photos.set(hash, await validatePreparedGalleryPhoto(output, source, plan.collection.slug));
    if (photos.size % 250 === 0)
      process.stdout.write(`Copias verificadas: ${photos.size}/${groups.size}.\n`);
  }
  return photos;
}

async function upsertStructure(options: ImportGalleryOptions, plan: Preparation): Promise<string> {
  const actor = await requireImportActor(options.actorId);
  const { id: collectionId } = await upsertGalleryCollectionAs(actor, plan.collection);
  for (const { slug, title, caption, sortOrder } of plan.albums) {
    await upsertGalleryAlbumAs(actor, { collectionId, slug, title, caption, sortOrder });
  }
  return collectionId;
}

function albumsByPhoto(plan: Preparation): Map<string, AlbumPlace[]> {
  const places = new Map<string, AlbumPlace[]>();
  for (const { slug, title, sourceHashes } of plan.albums) {
    for (const [sortOrder, hash] of sourceHashes.entries()) {
      const entries = places.get(hash) ?? [];
      entries.push({ slug, title, sortOrder });
      places.set(hash, entries);
    }
  }
  return places;
}

async function configureCollection(
  options: ImportGalleryOptions,
  collectionId: string,
  plan: Preparation,
): Promise<void> {
  await configureGalleryCollectionAs(await requireImportActor(options.actorId), {
    collectionId,
    heroSourceHash: plan.heroSourceHash,
    albumCovers: Object.fromEntries(
      plan.albums.map((album) => [album.slug, album.coverSourceHash]),
    ),
    featuredSourceHashes: plan.featuredSourceHashes,
  });
}

async function publishCollection(
  options: ImportGalleryOptions,
  collectionId: string,
  plan: Preparation,
): Promise<void> {
  await publishGalleryCollectionAs(await requireImportActor(options.actorId), {
    collectionId,
    expectedAlbumCounts: Object.fromEntries(
      plan.albums.map((album) => [album.slug, album.sourceHashes.length]),
    ),
    expectedPhotoCount: plan.uniqueCount,
    expectedFeaturedCount: plan.featuredSourceHashes.length,
  });
}

export async function importGallery(options: ImportGalleryOptions): Promise<void> {
  if (
    !Number.isSafeInteger(options.concurrency) ||
    options.concurrency < 1 ||
    options.concurrency > 4
  )
    throw new GalleryImportError("La carga admite entre una y cuatro fotos concurrentes");
  const output = await realpath(resolve(options.output));
  if (isInRepository(output)) {
    throw new GalleryImportError("Los checkpoints privados deben quedar fuera del repositorio");
  }
  const targetHash = galleryTargetHash(options.targetOrigin, getEnv());
  const lockPath = join(output, `import-${targetHash}.lock`);
  await lockImport(lockPath);
  try {
    const { plan, entries } = await readPreparation(output);
    const checkpoint = await openCheckpoint(
      join(output, `import-${targetHash}.json`),
      targetHash,
      plan,
    );
    const photos = await verifyLocalCopies(output, plan, entries);
    if (options.verifyOnly) {
      await verifyGallery(options, plan, photos);
      return;
    }
    const collectionId = await upsertStructure(options, plan);
    // El JSON no salta fotos: la base y HEAD se reconsultan incluso si el proceso anterior terminó.
    await checkpoint.save({ collectionId, configured: false, published: false });
    const places = albumsByPhoto(plan);
    const collection = { id: collectionId, title: plan.collection.title };
    const label = "Fotos verificadas en destino";
    await eachPhoto(options, [...photos.values()], label, async (photo, actor) => {
      const albums = places.get(photo.sourceHash) ?? [];
      const id = await importPhoto(actor, output, photo, collection, albums);
      // Solo la confirmación de la transacción de registro acredita progreso remoto.
      checkpoint.registered[photo.sourceHash] = id;
      await checkpoint.save({ updatedAt: now() });
    });
    await configureCollection(options, collectionId, plan);
    await checkpoint.save({ configured: true, updatedAt: now() });
    if (options.publish) {
      await publishCollection(options, collectionId, plan);
      await checkpoint.save({ published: true, updatedAt: now() });
    }
    process.stdout.write(
      `Carga completa: ${plan.uniqueCount} fotos únicas en ${plan.albums.length} álbumes; colección ${options.publish ? "publicada para integrantes" : "en borrador privado"}.\n`,
    );
  } finally {
    await rm(lockPath, { force: true });
    await closeDb();
  }
}
