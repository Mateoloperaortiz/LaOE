import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { expect } from "vitest";
import { confirmUploadAs, getMedia, prepareUpload } from "@/modules/content";
import { lockPersonAnonymization } from "@/modules/people";
import { drainOutbox } from "./outbox";

/** Un PNG de ruido sin comprimir: pesa lo que mide, así pasa el mínimo de bytes de un medio. */
export async function noisePng(width: number, height: number): Promise<Buffer> {
  return sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
    .png({ compressionLevel: 0 })
    .toBuffer();
}

/**
 * Sube un archivo al bucket como hace el navegador: el POST prefirmado que devolvió `prepareUpload`,
 * con sus campos y el archivo al final. No confirma la subida: eso lo decide cada prueba.
 */
export async function uploadAsBrowser(
  prepared: { url: string; fields: Record<string, string> },
  file: { bytes: Buffer | string; contentType: string; filename: string },
): Promise<void> {
  const form = new FormData();
  for (const [name, value] of Object.entries(prepared.fields)) {
    form.append(name, value);
  }
  const part = typeof file.bytes === "string" ? file.bytes : Uint8Array.from(file.bytes);
  form.append("file", new Blob([part], { type: file.contentType }), file.filename);
  const response = await fetch(prepared.url, { method: "POST", body: form });
  expect([200, 201, 204]).toContain(response.status);
}

/** Lo que compone la capa de la app: content pregunta y people responde con la persona tomada. */
const ownerCheck = { lockOwner: lockPersonAnonymization };

/**
 * Sube una foto de perfil o un medio público como hace el navegador, lo confirma y lo procesa por el
 * outbox. Deja en `keys` lo que quedó en el bucket, para que la prueba lo borre al terminar.
 */
export async function uploadMedia(
  personId: string,
  purpose: "media" | "photo",
  file: { bytes: Buffer; contentType?: "image/jpeg" | "image/png" },
  keys: string[],
): Promise<{ id: string; originalKey: string }> {
  const { bytes, contentType = "image/png" } = file;
  const visibility = purpose === "photo" ? "PRIVATE" : "PUBLIC";
  const prepared = await prepareUpload(
    { filename: "imagen", contentType, byteSize: bytes.byteLength, visibility, purpose },
    { personId },
  );
  keys.push(prepared.key);
  await uploadAsBrowser(prepared, { bytes, contentType, filename: "imagen" });
  const { id } = await confirmUploadAs(
    { personId, ip: null },
    { key: prepared.key, filename: "imagen", visibility, purpose },
    purpose === "photo" ? { by: "SELF" } : { by: "ADMIN" },
    ownerCheck,
  );
  await drainOutbox();
  keys.push(...Object.values((await getMedia(id))?.variants ?? {}).map((variant) => variant.key));
  return { id, originalKey: prepared.key };
}
