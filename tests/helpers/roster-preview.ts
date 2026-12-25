import { createRosterPreviewAs, getRosterPreview, type RosterPreview } from "@/modules/people";

/** Sube el archivo del roster y lee su vista previa, con el `jobId` que después se aplica. */
export async function previewRoster(
  actorId: string,
  termId: string,
  bytes: Uint8Array,
): Promise<RosterPreview> {
  const { jobId } = await createRosterPreviewAs(
    { personId: actorId, ip: null },
    { filename: "roster.csv", contentType: "text/csv", bytes, termId },
  );
  const preview = await getRosterPreview(jobId);
  if (!preview) throw new Error("sin vista previa");
  return preview;
}
