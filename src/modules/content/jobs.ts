import { mediaBackfill, mediaProcess } from "@/domain-events/content";
import { personAnonymized } from "@/domain-events/people";
import { onEvent } from "@/jobs/registry";
import { deletePhotosFor } from "./domain/media";
import { queueFullVariantBackfill } from "./domain/media-backfill";
import { processMedia } from "./domain/media-process";

// Variantes de imagen por outbox (ADR-022): encoladas al confirmar una subida.
onEvent(mediaProcess, async ({ assetId }, ctx) => {
  const outcome = await processMedia(assetId);
  ctx.log.info({ assetId, outcome }, "medio procesado");
});

onEvent(mediaBackfill, async ({ cursor }, ctx) => {
  const result = await queueFullVariantBackfill({ cursor, eventId: ctx.id });
  ctx.log.info({ cursor, ...result }, "relleno de medios: lote encolado");
});

// El comando de people solo suelta la referencia (ADR-116): el bucket es red y se limpia aquí, donde un
// fallo deja el evento en espera y el poller lo reintenta.
onEvent(personAnonymized, async ({ personId }, ctx) => {
  const photos = await deletePhotosFor(personId);
  ctx.log.info({ personId, photos }, "fotos propias borradas al anonimizar");
});
