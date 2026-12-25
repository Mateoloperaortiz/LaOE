import { createId } from "@paralleldrive/cuid2";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "@/db/client";
import { onDuplicate } from "@/db/errors";
import { containsText, filterBy } from "@/db/filters";
import { type Page, type PageRequest, readPage, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand, type Tx } from "@/db/tx";
import { mediaProcess } from "@/domain-events/content";
import { eventOf } from "@/domain-events/define";
import {
  deleteObject,
  headObject,
  type PresignUploadInput,
  presignRead,
  presignUpload,
} from "@/shared/adapters/storage";
import { type CopyCode, t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { type MediaVariants, mediaAsset } from "../schema";
import {
  confirmablePurpose,
  DELIVERY,
  isAllowedSize,
  isAllowedType,
  MEDIA_MAX_BYTES,
  MEDIA_MIN_BYTES,
  mediaObjectKeys,
  mediaProcessDedupeKey,
  PHOTO_KEY_PREFIX,
  PHOTO_MAX_BYTES,
  photoKey,
  photoPrefix,
  pickVariant,
  UPLOAD_EXPIRY_SECONDS,
  UPLOAD_KEY_PATTERN,
  UPLOAD_PURPOSES,
  type UploadPurpose,
  type UploadScope,
  uploadKey,
} from "./media-pure";

// Medios (ADR-022, ADR-033): subida directa prefirmada, confirmación, y entrega por redirección.

export type MediaRow = typeof mediaAsset.$inferSelect;

const visibilitySchema = z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC");
const purposeSchema = z.enum(UPLOAD_PURPOSES).default("media");

export const prepareUploadSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(3).max(100),
  byteSize: z.number().int().positive(),
  visibility: visibilitySchema,
  purpose: purposeSchema,
});

// Sin `purpose` es una subida del admin.
type PrepareUploadInput = Omit<z.infer<typeof prepareUploadSchema>, "purpose"> & {
  purpose?: UploadPurpose;
};

export interface PreparedUpload {
  key: string;
  url: string;
  fields: Record<string, string>;
  expiresAt: string;
}

export async function signUpload(
  input: Omit<PresignUploadInput, "expiresInSeconds">,
): Promise<PreparedUpload> {
  const upload = await presignUpload({ ...input, expiresInSeconds: UPLOAD_EXPIRY_SECONDS });
  return {
    key: input.key,
    url: upload.url,
    fields: upload.fields,
    expiresAt: upload.expiresAt.toISOString(),
  };
}

const UPLOAD_RULES = {
  media: { maxBytes: MEDIA_MAX_BYTES, typeError: "T-361", sizeError: "T-362" },
  photo: { maxBytes: PHOTO_MAX_BYTES, typeError: "T-419", sizeError: "T-419" },
} as const satisfies Record<
  UploadPurpose,
  { maxBytes: number; typeError: CopyCode; sizeError: CopyCode }
>;

function uploadRejection(
  contentType: string,
  byteSize: number,
  purpose: UploadPurpose,
): DomainError | null {
  const { maxBytes, typeError, sizeError } = UPLOAD_RULES[purpose];
  if (!isAllowedType(contentType)) {
    return new DomainError(t(typeError), "file");
  }
  if (!isAllowedSize(byteSize, maxBytes)) {
    return new DomainError(t(sizeError), "file");
  }
  return null;
}

/**
 * Un POST prefirmado de 10 minutos con tipo y tamaño acotados: ADMIN para medios; cualquier
 * persona con sesión para su propia foto.
 */
export async function prepareUpload(
  input: PrepareUploadInput,
  owner?: { personId: string },
): Promise<PreparedUpload> {
  const { contentType, byteSize, purpose = "media" } = input;
  const photo = purpose === "photo";
  if (photo && !owner) {
    throw new DomainError(t("T-363"), "file");
  }
  const rejection = uploadRejection(contentType, byteSize, purpose);
  if (rejection) {
    throw rejection;
  }
  const key =
    photo && owner
      ? photoKey(owner.personId, contentType, createId())
      : uploadKey(contentType, createId());
  return signUpload({
    key,
    contentType,
    minBytes: MEDIA_MIN_BYTES,
    maxBytes: UPLOAD_RULES[purpose].maxBytes,
  });
}

export const confirmUploadSchema = z.object({
  key: z.string().regex(UPLOAD_KEY_PATTERN),
  filename: z.string().trim().min(1).max(200),
  visibility: visibilitySchema,
  purpose: purposeSchema,
});

type ConfirmUploadInput = z.infer<typeof confirmUploadSchema>;

/**
 * Lo compone la app con `people`, que `content` no importa (`MODULE_DEPS`): toma a la persona hasta el
 * fin de la transacción y dice si ya fue anonimizada, o `null` si no existe.
 */
interface UploadOwnerCheck {
  lockOwner: (tx: Tx, personId: string) => Promise<{ anonymized: boolean } | null>;
}

/**
 * La foto propia de una persona anonimizada no se confirma (ADR-116): una fila que nazca después de
 * `deletePhotosFor` quedaría viva y entregable. La persona queda tomada hasta el fin de la transacción,
 * así que una anonimización que llegue ahora espera y después se lleva esta foto.
 */
async function requireLivingOwner(
  ctx: CommandContext,
  key: string,
  owner: UploadOwnerCheck,
): Promise<void> {
  const personId = ctx.actor.personId;
  const person = personId ? await owner.lockOwner(ctx.tx, personId) : null;
  if (person !== null && typeof person?.anonymized !== "boolean") {
    throw new Error("La comprobación del dueño de la foto respondió algo que no se reconoce");
  }
  if (person === null || person.anonymized) {
    await deleteObject(key);
    throw new DomainError(t("T-363"), "file");
  }
}

/**
 * Decide primero si esa clave se puede confirmar con el alcance declarado (ADR-113): si no, responde
 * como a una subida que no existe, sin tocar el objeto.
 */
export async function confirmUpload(
  ctx: CommandContext,
  input: ConfirmUploadInput,
  scope: UploadScope,
  owner: UploadOwnerCheck,
): Promise<{ id: string }> {
  if (typeof owner?.lockOwner !== "function") {
    throw new Error("Confirmar una subida exige la comprobación del dueño de la foto");
  }
  const purpose = confirmablePurpose({
    key: input.key,
    purpose: input.purpose,
    scope,
    personId: ctx.actor.personId,
  });
  if (purpose === null) {
    throw new DomainError(t("T-363"), "file");
  }
  const photo = purpose === "photo";
  const visibility = photo ? "PRIVATE" : input.visibility;
  const info = await headObject(input.key);
  if (!info || info.byteSize === null) {
    throw new DomainError(t("T-363"), "file");
  }
  const contentType = info.contentType ?? "";
  const rejection = uploadRejection(contentType, info.byteSize, purpose);
  if (rejection) {
    await deleteObject(input.key);
    throw rejection;
  }
  if (photo) {
    await requireLivingOwner(ctx, input.key, owner);
  }
  const row = await writtenRow(
    ctx.tx
      .insert(mediaAsset)
      .values({
        visibility,
        objectKey: input.key,
        originalFilename: input.filename,
        contentType,
        byteSize: info.byteSize,
        uploadedById: ctx.actor.personId,
        status: "PENDING",
      })
      .returning({ id: mediaAsset.id })
      .catch(onDuplicate("media_asset_object_key_unique", t("T-363"), "file")),
  );
  await ctx.audit({
    action: "media.uploaded",
    entityType: "media_asset",
    entityId: row.id,
    after: { objectKey: input.key, contentType, byteSize: info.byteSize, visibility },
  });
  await ctx.emit(
    eventOf(mediaProcess, { assetId: row.id }, { dedupeKey: mediaProcessDedupeKey(row.id) }),
  );
  return row;
}

export function confirmUploadAs(
  actor: Actor,
  input: ConfirmUploadInput,
  scope: UploadScope,
  owner: UploadOwnerCheck,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => confirmUpload(ctx, input, scope, owner));
}

interface MediaListParams extends PageRequest {
  q: string;
  status?: string | undefined;
}

export async function listMedia(params: MediaListParams): Promise<Page<MediaRow>> {
  const where = and(
    containsText(params.q, mediaAsset.originalFilename),
    filterBy(mediaAsset.status, params.status),
  );
  const db = getDb();
  return readPage(
    params,
    db.select().from(mediaAsset).where(where).orderBy(desc(mediaAsset.createdAt)),
    db.$count(mediaAsset, where),
  );
}

export async function getMedia(id: string): Promise<MediaRow | null> {
  const [row] = await getDb().select().from(mediaAsset).where(eq(mediaAsset.id, id)).limit(1);
  return row ?? null;
}

/** Lo que una portada necesita para renderizarse con `srcset`. */
export interface MediaRef {
  id: string;
  width: number | null;
  height: number | null;
  variants: MediaVariants;
}

const refColumns = {
  id: mediaAsset.id,
  width: mediaAsset.width,
  height: mediaAsset.height,
  variants: mediaAsset.variants,
};

/** Medio público y listo por id, o null; para portadas de eventos y ediciones. */
export const getPublicMediaRef = cache(async (id: string): Promise<MediaRef | null> => {
  const [row] = await getDb()
    .select(refColumns)
    .from(mediaAsset)
    .where(
      and(
        eq(mediaAsset.id, id),
        eq(mediaAsset.visibility, "PUBLIC"),
        eq(mediaAsset.status, "READY"),
      ),
    )
    .limit(1);
  return row ?? null;
});

/** Opciones para elegir una portada en el admin: medios públicos listos, los más nuevos primero. */
export async function listReadyPublicMedia(): Promise<Array<{ id: string; label: string }>> {
  const rows = await getDb()
    .select({
      id: mediaAsset.id,
      originalFilename: mediaAsset.originalFilename,
      width: mediaAsset.width,
      height: mediaAsset.height,
    })
    .from(mediaAsset)
    .where(and(eq(mediaAsset.visibility, "PUBLIC"), eq(mediaAsset.status, "READY")))
    .orderBy(desc(mediaAsset.createdAt), asc(mediaAsset.originalFilename))
    .limit(200);
  return rows.map((row) => ({
    id: row.id,
    label:
      row.width && row.height
        ? `${row.originalFilename} · ${row.width}×${row.height}`
        : row.originalFilename,
  }));
}

/**
 * Borra las fotos propias de una persona (ADR-030): las que están bajo `photos/<personId>/`. Un medio
 * que subió como ADMIN no es suyo y se queda. Primero los objetos y al final las filas, retenidas: si el
 * bucket falla nada se confirma y el reintento empieza de nuevo.
 */
export async function deletePhotosFor(personId: string): Promise<number> {
  return getDb().transaction(async (tx) => {
    const photos = await tx
      .select({
        id: mediaAsset.id,
        objectKey: mediaAsset.objectKey,
        variants: mediaAsset.variants,
      })
      .from(mediaAsset)
      .where(sql`starts_with(${mediaAsset.objectKey}, ${photoPrefix(personId)})`)
      .orderBy(asc(mediaAsset.id))
      .for("update");
    if (photos.length === 0) {
      return 0;
    }
    for (const photo of photos) {
      for (const key of mediaObjectKeys(photo)) {
        await deleteObject(key);
      }
    }
    await tx.delete(mediaAsset).where(
      inArray(
        mediaAsset.id,
        photos.map((photo) => photo.id),
      ),
    );
    return photos.length;
  });
}

/** Quiénes tienen todavía alguna foto propia registrada: el `<personId>` de `photos/<personId>/…`. */
export async function listPhotoOwners(): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ personId: sql<string>`split_part(${mediaAsset.objectKey}, '/', 2)` })
    .from(mediaAsset)
    .where(sql`starts_with(${mediaAsset.objectKey}, ${PHOTO_KEY_PREFIX})`);
  return rows.map((row) => row.personId);
}

export type SignedRedirect =
  | { status: 404 }
  | { status: 403 }
  | { status: 302; url: string; cacheControl: string };

/**
 * Lo que se firma es siempre una variante recodificada (ADR-114). El original solo se firma para un
 * medio que todavía no tiene la completa, hasta que el relleno lo alcance.
 */
export async function resolveMediaRedirect(
  id: string,
  requestedWidth: number | null,
  viewer: { authenticated: boolean },
): Promise<SignedRedirect> {
  const asset = await getMedia(id);
  if (!asset || asset.status !== "READY") {
    return { status: 404 };
  }
  if (asset.visibility === "PRIVATE" && !viewer.authenticated) {
    return { status: 403 };
  }
  const variant = pickVariant(asset.variants, requestedWidth);
  const delivery = DELIVERY[asset.visibility];
  const url = await presignRead(variant?.key ?? asset.objectKey, delivery.expiresInSeconds);
  return { status: 302, url, cacheControl: delivery.cacheControl };
}
