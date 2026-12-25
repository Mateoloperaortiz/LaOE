import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  confirmUploadAs,
  getPublicMediaRef,
  listReadyPublicMedia,
  prepareUpload,
  resolveMediaRedirect,
} from "@/modules/content/domain/media";
import { processMedia } from "@/modules/content/domain/media-process";
import { mediaAsset } from "@/modules/content/schema";
import { lockPersonAnonymization } from "@/modules/people";
import { outbox } from "@/modules/system/schema";
import { deleteObject, headObject } from "@/shared/adapters/storage";
import { tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { IMAGE_MAX_OUTPUT_PIXELS } from "@/shared/lib/image-decoder";
import { uploadAsBrowser } from "../helpers/media";
import { noisePng } from "../helpers/noise-png";
import { drainOutbox } from "../helpers/outbox";
import { truncateAll } from "./db";

// Contra Garage en local: la subida directa se simula con fetch y FormData, como hace el navegador.

const keys: string[] = [];

/** Sube el archivo como PNG, sin confirmarlo, y devuelve su clave. */
async function uploadDirect(bytes: Buffer | string, filename: string) {
  const contentType = "image/png";
  const prepared = await prepareUpload({
    filename,
    contentType,
    byteSize: Buffer.byteLength(bytes),
    visibility: "PUBLIC",
  });
  keys.push(prepared.key);
  await uploadAsBrowser(prepared, { bytes, contentType, filename });
  return prepared.key;
}

/** Lo que compone la capa de la app: content pregunta y people responde con la persona tomada. */
const ownerCheck = { lockOwner: lockPersonAnonymization };

/** Confirma como ADMIN un medio ya subido. */
function confirmMedia(key: string, filename: string, visibility: "PUBLIC" | "PRIVATE") {
  return confirmUploadAs(
    SYSTEM_ACTOR,
    { key, filename, visibility, purpose: "media" },
    { by: "ADMIN" },
    ownerCheck,
  );
}

describe("medios", () => {
  beforeEach(truncateAll);
  afterAll(async () => {
    await Promise.all(keys.map((key) => deleteObject(key).catch(() => undefined)));
    await closeDb();
  });

  it("un medio cuyo tipo guardado no es de los admitidos queda fallido con el motivo del catálogo", async () => {
    const [row] = await getDb()
      .insert(mediaAsset)
      .values({
        objectKey: "uploads/tipo-de-antes.gif",
        originalFilename: "tipo-de-antes.gif",
        contentType: "image/gif",
        byteSize: 10_000,
      })
      .returning({ id: mediaAsset.id });
    const id = row?.id ?? "";
    expect(await processMedia(id)).toBe("failed");
    const [asset] = await getDb().select().from(mediaAsset).where(eq(mediaAsset.id, id));
    expect(asset).toMatchObject({ status: "FAILED", error: tList("T-3207")[1] });
  });

  it("rechaza tipos y tamaños fuera de regla antes de firmar", async () => {
    await expect(
      prepareUpload({
        filename: "a.gif",
        contentType: "image/gif",
        byteSize: 10_000,
        visibility: "PUBLIC",
      }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      prepareUpload({
        filename: "a.png",
        contentType: "image/png",
        byteSize: 100,
        visibility: "PUBLIC",
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("confirma una subida, genera las variantes por outbox y resuelve el 302 por ancho", async () => {
    const png = await noisePng(1200, 800);
    const key = await uploadDirect(png, "portada.png");

    const { id } = await confirmMedia(key, "portada.png", "PUBLIC");
    const [pending] = await getDb().select().from(mediaAsset).where(eq(mediaAsset.id, id));
    expect(pending).toMatchObject({
      status: "PENDING",
      contentType: "image/png",
      byteSize: png.byteLength,
    });
    const [job] = await getDb()
      .select()
      .from(outbox)
      .where(
        and(eq(outbox.eventType, "media.process"), eq(outbox.dedupeKey, `media.process:${id}`)),
      );
    expect(job?.payload).toEqual({ assetId: id });
    // Confirmar dos veces la misma clave falla.
    await expect(confirmMedia(key, "portada.png", "PUBLIC")).rejects.toBeInstanceOf(DomainError);

    // Todavía no está lista: la entrega responde 404.
    expect(await resolveMediaRedirect(id, 960, { authenticated: false })).toEqual({ status: 404 });

    expect(await processMedia(id)).toBe("ready");
    const [asset] = await getDb().select().from(mediaAsset).where(eq(mediaAsset.id, id));
    expect(asset).toMatchObject({ status: "READY", width: 1200, height: 800, error: null });
    // 1600 agrandaría; `full` es la completa, que se entrega en lugar del original (ADR-114).
    expect(Object.keys(asset?.variants ?? {}).sort()).toEqual(["full", "w480", "w960"]);
    for (const variant of Object.values(asset?.variants ?? {})) {
      keys.push(variant.key);
      expect(await headObject(variant.key)).toMatchObject({ contentType: "image/webp" });
      expect(variant.byteSize).toBeGreaterThan(0);
    }
    expect(asset?.variants.w480?.height).toBe(320);
    // Procesar de nuevo no repite el trabajo.
    expect(await processMedia(id)).toBe("skipped");

    const exact = await resolveMediaRedirect(id, 960, { authenticated: false });
    expect(exact.status).toBe(302);
    if (exact.status === 302) {
      expect(exact.url).toContain(`variants/${id}/w960.webp`);
      expect(exact.cacheControl).toBe("public, max-age=518400");
      expect((await fetch(exact.url)).status).toBe(200);
    }
    const between = await resolveMediaRedirect(id, 700, { authenticated: false });
    expect(between.status === 302 && between.url).toContain("w480.webp");
    const whole = await resolveMediaRedirect(id, null, { authenticated: false });
    expect(whole.status === 302 && whole.url).toContain(`variants/${id}/full.webp`);
    expect(whole.status === 302 && whole.url).not.toContain(key);

    expect(await getPublicMediaRef(id)).toMatchObject({ id, width: 1200, height: 800 });
    expect(await listReadyPublicMedia()).toEqual([{ id, label: "portada.png · 1200×800" }]);
  });

  it("marca FAILED sin reintento un objeto que no es una imagen y exige sesión para lo privado", async () => {
    const text = "esto no es una imagen ".repeat(400); // > 5 KB
    const key = await uploadDirect(text, "falso.png");
    const { id } = await confirmMedia(key, "falso.png", "PRIVATE");
    expect(await processMedia(id)).toBe("failed");
    const [asset] = await getDb().select().from(mediaAsset).where(eq(mediaAsset.id, id));
    expect(asset?.status).toBe("FAILED");
    expect(asset?.error).toContain("decodificar");
    expect(await resolveMediaRedirect(id, null, { authenticated: true })).toEqual({ status: 404 });

    const png = await noisePng(300, 200);
    const privateKey = await uploadDirect(png, "privada.png");
    const created = await confirmMedia(privateKey, "privada.png", "PRIVATE");
    expect(await processMedia(created.id)).toBe("ready");
    expect(await resolveMediaRedirect(created.id, null, { authenticated: false })).toEqual({
      status: 403,
    });
    const allowed = await resolveMediaRedirect(created.id, null, { authenticated: true });
    expect(allowed.status).toBe(302);
    if (allowed.status === 302) {
      expect(allowed.cacheControl).toBe("private, max-age=300");
    }
    // Sin variantes de ancho (300 px no admite ninguna) se sirve la completa, y no es pública.
    expect(await getPublicMediaRef(created.id)).toBeNull();
  });

  it("un medio de más píxeles que el tope queda fallido con su motivo y sin variantes", async () => {
    // 40.008.000 píxeles de un solo color: 0,5 MB, dentro del tamaño que admite la subida.
    const png = await sharp({
      create: { width: 8000, height: 5001, channels: 3, background: { r: 10, g: 120, b: 200 } },
    })
      .png()
      .toBuffer();
    const key = await uploadDirect(png, "enorme.png");
    const { id } = await confirmMedia(key, "enorme.png", "PUBLIC");

    // El job corre por el outbox y termina: un fallo del handler rompería el drenado.
    await drainOutbox();

    const [asset] = await getDb().select().from(mediaAsset).where(eq(mediaAsset.id, id));
    expect(asset).toMatchObject({ status: "FAILED", error: tList("T-3207")[2] });
    expect(asset?.variants).toEqual({});
    expect(await headObject(`variants/${id}/w480.webp`)).toBeNull();
    expect(await resolveMediaRedirect(id, 480, { authenticated: false })).toEqual({ status: 404 });
    expect(await drainOutbox()).toEqual({ processed: 0, failed: 0 });
  });

  it("un medio alto y angosto queda listo con cada variante dentro del tope de píxeles de salida", async () => {
    // 1600 × 16.000 con transparencia: 25,6 megapíxeles que pasan el tope de entrada y el
    // presupuesto de memoria. Reducir a un ancho no le acota el alto (ADR-119).
    const png = await sharp({
      create: {
        width: 1600,
        height: 16_000,
        channels: 4,
        background: { r: 10, g: 120, b: 200, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer();
    const key = await uploadDirect(png, "alta.png");
    const { id } = await confirmMedia(key, "alta.png", "PUBLIC");

    await drainOutbox();

    const [asset] = await getDb().select().from(mediaAsset).where(eq(mediaAsset.id, id));
    expect(asset).toMatchObject({ status: "READY", width: 1600, height: 16_000 });
    const sizes = Object.fromEntries(
      Object.entries(asset?.variants ?? {}).map(([name, variant]) => [
        name,
        `${variant.width}x${variant.height}`,
      ]),
    );
    // La de 480 y la completa ya cabían; las de 960 y 1600 salen enteras, reducidas al tope.
    expect(sizes).toEqual({
      w480: "480x4800",
      w960: "809x8090",
      w1600: "809x8090",
      full: "256x2560",
    });
    for (const variant of Object.values(asset?.variants ?? {})) {
      expect(variant.width * variant.height).toBeLessThanOrEqual(IMAGE_MAX_OUTPUT_PIXELS);
      keys.push(variant.key);
    }
  });
});
