import { getDb } from "@/db/client";
import { personAnonymized } from "@/domain-events/people";
import { onEvent } from "@/jobs/registry";
import { onMembershipEnded } from "@/modules/people";
import { deleteSubmissionsFor } from "./domain/submissions";

// Al salir de la OE o anonimizarse se borran las respuestas de formularios (ADR-030, ADR-037).

onMembershipEnded(async (tx, personId) => ({ deleted: await deleteSubmissionsFor(tx, personId) }), {
  kept: "baja atrasada: la persona ya volvió y conserva sus respuestas",
  purged: "respuestas de formularios borradas al salir",
});

onEvent(personAnonymized, async ({ personId }, ctx) => {
  const deleted = await deleteSubmissionsFor(getDb(), personId);
  ctx.log.info({ personId, deleted }, "respuestas de formularios borradas por anonimización");
});
