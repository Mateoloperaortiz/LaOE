import { actorContext } from "@/app/_lib/actor";
import { redirectFromDownload } from "@/app/_lib/download";
import { NO_STORE } from "@/app/api/_lib/json-route";
import { getActor, hasRecentStepUp } from "@/modules/identity";
import { recordSelfExport } from "@/modules/system";
import { ownDataFile } from "./export-file";
import { readOwnRecords } from "./records";

export const dynamic = "force-dynamic";

/** Acceso del titular (ADR-143): sesión y paso reciente antes de toda lectura. */
export async function GET() {
  const actor = await getActor();
  if (!actor) {
    // La descarga sale de la sección de privacidad de Ajustes (ADR-113).
    return redirectFromDownload("SIGN_IN", "/app/ajustes");
  }
  if (!hasRecentStepUp(actor)) {
    return redirectFromDownload("STEP_UP", "/app/ajustes");
  }
  const records = await readOwnRecords(actor.personId);
  if (!records) {
    return new Response("No existe", { status: 404, headers: NO_STORE });
  }
  await recordSelfExport(await actorContext(actor));
  const file = ownDataFile(records);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(file, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="mis-datos-${date}.json"`,
      ...NO_STORE,
    },
  });
}
