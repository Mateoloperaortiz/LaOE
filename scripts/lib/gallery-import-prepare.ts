import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, type Stats } from "node:fs";
import { mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp, { type Metadata } from "sharp";
import { z } from "zod";
import { sha256Hex } from "@/shared/lib/sha256";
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
  preparedPhotoSchema,
  type SourceEntry,
  sourceIndexSchema,
} from "./gallery-import-model";
import { isInsideFolder } from "./inside-folder";

const execute = promisify(execFile);
const MAX_SOURCE_BYTES = 128 * 1024 * 1024;
export const IMAGE_OPTIONS = { failOn: "warning", limitInputPixels: 80_000_000 } as const;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

interface PrepareGalleryOptions {
  source: string;
  output: string;
  collection: Preparation["collection"];
  banner: string;
  highlights?: string;
  expectedSourceCount?: number;
  expectedUniqueCount?: number;
  concurrency: number;
  maxPhotos?: number;
}

export async function writeGalleryJson(path: string, value: unknown): Promise<void> {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

export async function readGalleryJson<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const info = await stat(path);
  if (!info.isFile() || info.size > 64 * 1024 * 1024) {
    throw new GalleryImportError("Un manifiesto no es regular o supera el límite local");
  }
  const parsed = schema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) throw new GalleryImportError("Un manifiesto local no cumple su contrato");
  return parsed.data;
}

function failedWith(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

export function isInRepository(path: string): boolean {
  return isInsideFolder(REPO_ROOT, path);
}

export async function optionalGalleryJson<T>(
  path: string,
  schema: z.ZodType<T>,
): Promise<T | null> {
  try {
    return await readGalleryJson(path, schema);
  } catch (error) {
    if (failedWith(error, "ENOENT")) return null;
    throw error;
  }
}

/** Deja de tomar elementos tras el primer fallo y espera las escrituras que ya empezaron. */
export async function forEachConcurrently<T>(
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

async function scanPaths(root: string, directory = root): Promise<string[]> {
  const paths: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = join(directory, entry.name);
    // No se siguen enlaces: una carpeta excluida no vuelve por otro nombre.
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory() && !isExcludedGalleryDirectory(entry.name)) {
      paths.push(...(await scanPaths(root, path)));
    } else if (entry.isFile() && isGalleryPhotoPath(entry.name)) {
      paths.push(relative(root, path).split(sep).join("/"));
    }
  }
  return paths.sort((a, b) => a.localeCompare(b, "es"));
}

async function hashSource(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest("hex");
}

type FileStamp = Pick<SourceEntry, "byteSize" | "mtimeMs" | "ctimeMs">;

function stampOf({ size, mtimeMs, ctimeMs }: Stats): FileStamp {
  return { byteSize: size, mtimeMs, ctimeMs };
}

function sameStamp(a: FileStamp, b: FileStamp): boolean {
  return a.byteSize === b.byteSize && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

/** El SHA256 de un original; el del escaneo anterior vale mientras el archivo no haya cambiado. */
async function scanSource(
  path: string,
  relativePath: string,
  cached: SourceEntry | undefined,
): Promise<SourceEntry> {
  const info = await stat(path);
  if (!info.isFile() || info.size < 1 || info.size > MAX_SOURCE_BYTES) {
    throw new GalleryImportError("Un original no es regular o supera el límite de 128 MiB");
  }
  const stamp = stampOf(info);
  const sourceHash =
    cached && sameStamp(cached, stamp) ? cached.sourceHash : await hashSource(path);
  if (!sameStamp(stampOf(await stat(path)), stamp)) {
    throw new GalleryImportError("Un original cambió durante el escaneo; repetí la preparación");
  }
  return { relativePath, sourceHash, ...stamp };
}

async function scanSources(sourceRoot: string, output: string): Promise<SourceEntry[]> {
  const indexPath = join(output, "source-index.json");
  const previous = await optionalGalleryJson(indexPath, sourceIndexSchema);
  if (previous && previous.sourceRoot !== sourceRoot) {
    throw new GalleryImportError("El checkpoint pertenece a otra carpeta de origen");
  }
  const cached = new Map(previous?.entries.map((entry) => [entry.relativePath, entry]));
  const paths = await scanPaths(sourceRoot);
  const entries: SourceEntry[] = [];
  const saveIndex = ({ complete }: { complete: boolean }) =>
    writeGalleryJson(indexPath, {
      version: GALLERY_PREPARATION_VERSION,
      sourceRoot,
      complete,
      entries,
    });
  process.stdout.write(`Escaneo local: ${paths.length} fotos; se excluyen jugadores y videos.\n`);
  for (const relativePath of paths) {
    entries.push(
      await scanSource(join(sourceRoot, relativePath), relativePath, cached.get(relativePath)),
    );
    if (entries.length % 100 === 0) {
      await saveIndex({ complete: false });
      process.stdout.write(`SHA256 verificado: ${entries.length}/${paths.length}.\n`);
    }
  }
  await saveIndex({ complete: true });
  return entries;
}

export async function readPreparedGalleryPhoto(
  output: string,
  hash: string,
): Promise<PreparedPhoto> {
  const photo = await readGalleryJson(
    join(output, "photos", hash, "prepared.json"),
    preparedPhotoSchema,
  );
  if (photo.sourceHash !== hash)
    throw new GalleryImportError("El checkpoint de una foto no coincide con su SHA256");
  for (const variant of photo.variants) {
    const path = resolve(output, variant.path);
    if (!path.startsWith(`${resolve(output, "photos", hash)}${sep}`)) {
      throw new GalleryImportError("Una variante sale de su carpeta privada");
    }
    const bytes = await readFile(path);
    if (bytes.length !== variant.byteSize || sha256Hex(bytes) !== variant.sha256) {
      throw new GalleryImportError("Una variante local no coincide con su tamaño o SHA256");
    }
  }
  return photo;
}

/** Si la foto ya quedó preparada en una corrida anterior, para esta misma colección. */
async function alreadyPrepared(output: string, slug: string, hash: string): Promise<boolean> {
  const manifest = join(output, "photos", hash, "prepared.json");
  if (!(await optionalGalleryJson(manifest, preparedPhotoSchema))) return false;
  const existing = await readPreparedGalleryPhoto(output, hash);
  if (
    existing.variants.some((variant) => variant.key !== galleryObjectKey(slug, hash, variant.width))
  ) {
    throw new GalleryImportError("El checkpoint de las variantes pertenece a otra colección");
  }
  return true;
}

/** Los bytes que sharp puede leer: en macOS, un HEIC que no se deja decodificar pasa por `sips`. */
async function decodeSource(
  source: Buffer,
  relativePath: string,
  decodeFolder: string,
): Promise<{ input: Buffer; metadata: Metadata }> {
  const heic = /\.hei[cf]$/i.test(relativePath);
  try {
    const metadata = await sharp(source, IMAGE_OPTIONS).metadata();
    if (heic) {
      // La cabecera HEIF puede leerse aunque libvips no tenga el códec HEVC.
      await sharp(source, IMAGE_OPTIONS).resize({ width: 1, height: 1 }).png().toBuffer();
    }
    return { input: source, metadata };
  } catch (error) {
    if (!heic || process.platform !== "darwin") throw error;
    await mkdir(decodeFolder, { mode: 0o700 });
    const heicPath = join(decodeFolder, `source${extname(relativePath).toLowerCase()}`);
    const pngPath = join(decodeFolder, "decoded.png");
    await writeFile(heicPath, source, { mode: 0o600 });
    await execute("sips", ["-s", "format", "png", heicPath, "--out", pngPath], {
      timeout: 120_000,
      maxBuffer: 64_000,
    });
    const input = await readFile(pngPath);
    return { input, metadata: await sharp(input, IMAGE_OPTIONS).metadata() };
  }
}

function webpQuality(width: number): number {
  if (width <= 480) return 72;
  if (width <= 960) return 76;
  return width <= 1600 ? 80 : 82;
}

async function writeVariant(
  input: Buffer,
  target: number,
  original: { folder: string; slug: string; hash: string; width: number },
): Promise<PreparedPhoto["variants"][number]> {
  // sharp elimina EXIF, GPS, IPTC y XMP por defecto; no se usa keepMetadata.
  const { data, info } = await sharp(input, IMAGE_OPTIONS)
    .rotate()
    .resize({ width: target, withoutEnlargement: true })
    .webp({ quality: webpQuality(target), effort: 4 })
    .toBuffer({ resolveWithObject: true });
  const check = await sharp(data).metadata();
  if (check.exif || check.xmp || check.iptc || info.width > original.width) {
    throw new GalleryImportError("Una variante conservó metadatos o agrandó el original");
  }
  const filename = `w${info.width}.webp`;
  const temporary = join(original.folder, `${filename}.tmp`);
  await writeFile(temporary, data, { mode: 0o600 });
  await rename(temporary, join(original.folder, filename));
  return {
    path: `photos/${original.hash}/${filename}`,
    key: galleryObjectKey(original.slug, original.hash, info.width),
    width: info.width,
    height: info.height,
    byteSize: data.length,
    sha256: sha256Hex(data),
    contentType: "image/webp",
  };
}

async function preparePhoto(
  sourceRoot: string,
  output: string,
  slug: string,
  entry: SourceEntry,
): Promise<void> {
  const hash = entry.sourceHash;
  if (await alreadyPrepared(output, slug, hash)) return;
  const folder = join(output, "photos", hash);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const bytes = await readFile(join(sourceRoot, entry.relativePath));
  if (bytes.length !== entry.byteSize || sha256Hex(bytes) !== hash) {
    throw new GalleryImportError("Un original ya no coincide con el SHA256 del escaneo");
  }
  const decodeFolder = join(folder, "decode");
  try {
    const { input, metadata } = await decodeSource(bytes, entry.relativePath, decodeFolder);
    if (!metadata.width || !metadata.height)
      throw new GalleryImportError("No se pudieron leer las dimensiones de una foto");
    const rotated = [5, 6, 7, 8].includes(metadata.orientation ?? 1);
    const width = rotated ? metadata.height : metadata.width;
    const height = rotated ? metadata.width : metadata.height;
    const variants: PreparedPhoto["variants"] = [];
    for (const target of galleryVariantWidths(width)) {
      variants.push(await writeVariant(input, target, { folder, slug, hash, width }));
    }
    await writeGalleryJson(join(folder, "prepared.json"), {
      version: GALLERY_PREPARATION_VERSION,
      sourceHash: hash,
      sourceByteSize: entry.byteSize,
      width,
      height,
      variants,
    });
  } finally {
    await rm(decodeFolder, { recursive: true, force: true });
  }
}

const highlightsSchema = z.object({ images: z.array(z.object({ source: z.string() })) });

/** Crea la carpeta privada y comprueba que quede fuera del repositorio y del origen, enlaces incluidos. */
async function openPrivateOutput(path: string, sourceRoot: string): Promise<string> {
  const exposed = (folder: string) => isInRepository(folder) || isInsideFolder(sourceRoot, folder);
  const requested = resolve(path);
  if (exposed(requested)) {
    throw new GalleryImportError(
      "Las copias privadas deben quedar fuera del repositorio y del origen",
    );
  }
  await mkdir(requested, { recursive: true, mode: 0o700 });
  const output = await realpath(requested);
  if (exposed(output)) {
    throw new GalleryImportError("La carpeta privada resuelve dentro del repositorio o del origen");
  }
  return output;
}

async function writeLock(path: string): Promise<void> {
  await writeFile(path, String(process.pid), { flag: "wx", mode: 0o600 });
}

/** Toma el bloqueo, también el que dejó un proceso muerto; si el dueño sigue vivo, falla con `busy`. */
export async function acquireLock(path: string, busy: string): Promise<void> {
  try {
    await writeLock(path);
    return;
  } catch (error) {
    if (!failedWith(error, "EEXIST")) throw error;
  }
  const pid = Number(await readFile(path, "utf8"));
  if (!Number.isSafeInteger(pid) || pid < 1)
    throw new GalleryImportError("El bloqueo no es válido");
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (!failedWith(error, "ESRCH")) throw error;
    await rm(path);
    await writeLock(path);
    return;
  }
  throw new GalleryImportError(busy);
}

async function planPreparation(
  options: PrepareGalleryOptions,
  sourceRoot: string,
  entries: SourceEntry[],
  uniqueCount: number,
): Promise<Preparation> {
  const { expectedSourceCount, expectedUniqueCount } = options;
  if (expectedSourceCount && entries.length !== expectedSourceCount)
    throw new GalleryImportError("El conteo de archivos no coincide con el inventario esperado");
  if (expectedUniqueCount && uniqueCount !== expectedUniqueCount)
    throw new GalleryImportError(
      "El conteo de fotos únicas no coincide con el inventario esperado",
    );
  const byPath = new Map(
    entries.map((entry) => [resolve(sourceRoot, entry.relativePath), entry.sourceHash]),
  );
  const heroSourceHash = byPath.get(resolve(sourceRoot, options.banner));
  if (!heroSourceHash)
    throw new GalleryImportError("La portada elegida no aparece en las fotos incluidas");
  const highlights = options.highlights
    ? await readGalleryJson(resolve(options.highlights), highlightsSchema)
    : { images: [] };
  const featured = highlights.images.map((image) => {
    const hash = byPath.get(resolve(image.source));
    if (!hash) throw new GalleryImportError("Una foto destacada no aparece en las fotos incluidas");
    return hash;
  });
  return {
    version: GALLERY_PREPARATION_VERSION,
    sourceRoot,
    collection: options.collection,
    sourceCount: entries.length,
    uniqueCount,
    ...(expectedSourceCount ? { expectedSourceCount } : {}),
    ...(expectedUniqueCount ? { expectedUniqueCount } : {}),
    preparedCount: 0,
    complete: false,
    heroSourceHash,
    featuredSourceHashes: [...new Set(featured)],
    albums: planGalleryAlbums(entries),
  };
}

/** Prepara las fotos del plan: cuántas quedaron listas y cuáles fallaron. */
async function preparePhotos(
  options: PrepareGalleryOptions,
  output: string,
  plan: Preparation,
  groups: Map<string, SourceEntry[]>,
): Promise<{ preparedCount: number; failures: { sourceHash: string; errorType: string }[] }> {
  const ordered = [
    ...new Set([plan.heroSourceHash, ...plan.featuredSourceHashes, ...groups.keys()]),
  ];
  const selected = options.maxPhotos ? ordered.slice(0, options.maxPhotos) : ordered;
  let preparedCount = 0;
  const failures: { sourceHash: string; errorType: string }[] = [];
  sharp.cache(false);
  sharp.concurrency(1);
  process.stdout.write(
    `Preparación: ${plan.uniqueCount} fotos únicas; ${plan.sourceCount - plan.uniqueCount} copias conservan sus álbumes.\n`,
  );
  await forEachConcurrently(selected, options.concurrency, async (hash) => {
    const entry = groups.get(hash)?.[0];
    if (!entry) throw new GalleryImportError("Una foto del plan no tiene original");
    try {
      await preparePhoto(plan.sourceRoot, output, plan.collection.slug, entry);
      preparedCount++;
    } catch (error) {
      failures.push({
        sourceHash: hash,
        errorType:
          error instanceof GalleryImportError
            ? error.message
            : "No se pudo decodificar o escribir la foto",
      });
      process.stderr.write(`Foto ${hash.slice(0, 12)}: preparación pendiente.\n`);
    }
    if ((preparedCount + failures.length) % 25 === 0) {
      await writeGalleryJson(join(output, "progress.json"), {
        preparedCount,
        uniqueCount: plan.uniqueCount,
        failures: failures.length,
        updatedAt: new Date().toISOString(),
      });
      process.stdout.write(
        `WebP preparadas: ${preparedCount}/${plan.uniqueCount}; pendientes por error: ${failures.length}.\n`,
      );
    }
  });
  return { preparedCount, failures };
}

export async function prepareGallery(options: PrepareGalleryOptions): Promise<void> {
  const sourceRoot = await realpath(resolve(options.source));
  const output = await openPrivateOutput(options.output, sourceRoot);
  const lockPath = join(output, "prepare.lock");
  await acquireLock(lockPath, "Hay otra preparación activa en esta carpeta");
  try {
    const entries = await scanSources(sourceRoot, output);
    const groups = groupGallerySources(entries);
    const plan = await planPreparation(options, sourceRoot, entries, groups.size);
    preparationSchema.parse(plan);
    await writeGalleryJson(join(output, "manifest.json"), plan);
    const { preparedCount, failures } = await preparePhotos(options, output, plan, groups);
    const complete = preparedCount === plan.uniqueCount && failures.length === 0;
    await writeGalleryJson(join(output, "manifest.json"), { ...plan, preparedCount, complete });
    await writeGalleryJson(join(output, "failures.json"), failures);
    process.stdout.write(
      `Preparación ${complete ? "completa" : "parcial"}: ${preparedCount}/${plan.uniqueCount}. No se consultó la base ni se subió ningún archivo.\n`,
    );
    if (failures.length)
      throw new GalleryImportError(
        "Quedaron fotos pendientes; el registro privado permite revisar y reanudar",
      );
  } finally {
    await rm(lockPath, { force: true });
  }
}
