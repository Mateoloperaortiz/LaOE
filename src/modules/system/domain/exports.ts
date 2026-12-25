import { type PersonActor, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { personDataExported } from "@/domain-events/system";

/**
 * Guarda las filas que viajaron y el total real del listado: si difieren, el archivo salió
 * recortado (ADR-118).
 */
export async function recordExport(
  actor: PersonActor,
  resourceKey: string,
  counts: { rows: number; total: number },
): Promise<void> {
  await runCommand(actor, (ctx) =>
    ctx.audit({
      action: "export.csv",
      entityType: "export",
      entityId: resourceKey,
      after: { rows: counts.rows, total: counts.total },
    }),
  );
}

/** «Mis datos» (ADR-034): la persona se lleva su propio paquete. */
export async function recordSelfExport(actor: PersonActor): Promise<void> {
  const { personId } = actor;
  await runCommand(actor, async (ctx) => {
    await ctx.audit({
      action: "export.self",
      entityType: "person",
      entityId: personId,
      after: { format: "json" },
    });
    await ctx.emit(eventOf(personDataExported, { actorId: personId, personId }));
  });
}
