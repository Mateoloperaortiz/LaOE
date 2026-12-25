import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { occasionCancelled } from "@/domain-events/participation";
import { onEvent } from "@/jobs/registry";
import { cancelMatchPredictions } from "./domain/predictions";

// Al cancelar un partido del Athletic se anulan sus pronósticos y se devuelve lo apostado (ADR-197,
// precisión de la regla 7). Es idempotente: otra vuelta del aviso no encuentra nada por anular.
onEvent(occasionCancelled, async ({ occasionId, category }, ctx) => {
  if (category !== "ATHLETIC_MATCH") return;
  const cancelled = await runCommand(SYSTEM_ACTOR, (command) =>
    cancelMatchPredictions(command, occasionId, ctx.now),
  );
  if (cancelled > 0) ctx.log.info({ occasionId, cancelled }, "pronósticos anulados con el partido");
});
