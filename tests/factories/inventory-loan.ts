import { createId } from "@paralleldrive/cuid2";
import { getDb } from "@/db/client";
import { reserveAs, setReservationGrantAs } from "@/modules/inventory";
import { inventoryLoanApproval } from "@/modules/inventory/schema";
import { listLogisticsSources } from "@/modules/people";
import { seedAppointment, seedCommittee, seedCommitteeMembership, seedMember } from ".";
import { actor } from "./actor";

/**
 * Una VP Administrativa que le da el permiso de reservar a `directorId`, dirección de Logística de
 * un comité nuevo con ese `slug`.
 */
export async function seedReservationGrant(directorId: string, termId: string, slug: string) {
  const vp = await seedMember(`vp-${slug}@eafit.edu.co`, {
    firstName: "Vicepresidencia",
    lastName: `Sintética ${slug}`,
    source: "E2E",
  });
  await seedAppointment(vp, termId, "VP_ADMIN");
  const committeeId = await seedCommittee(slug, `Comité ${slug}`);
  await seedCommitteeMembership(directorId, committeeId, termId, "LOGISTICA");
  const source = (await listLogisticsSources(directorId)).find(
    (row) => row.committeeId === committeeId,
  );
  if (!source) throw new Error("Falta el cargo logístico sintético");
  await setReservationGrantAs(actor(vp), {
    sourceKind: source.kind,
    sourceId: source.id,
    enabled: true,
  });
  return { vp, source };
}

type ReserveInput = Parameters<typeof reserveAs>[1];
/** Los recorridos de disponibilidad y entrega parten de una lista ya avalada. */
export async function reserveFromApprovedList(
  actor: Parameters<typeof reserveAs>[0],
  input: Omit<ReserveInput, "approvalId" | "requestKey">,
) {
  if (!actor.personId) throw new Error("Falta el director de la prueba");
  const id = createId();
  await getDb()
    .insert(inventoryLoanApproval)
    .values({
      id,
      requesterId: actor.personId,
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
      scopeLabel: "Logística de prueba",
      purpose: "OTHER",
      eventStartsOn: input.startsAt.slice(0, 10),
      eventEndsOn: input.endsAt.slice(0, 10),
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      title: "Préstamo de prueba",
      minutes: "Acta sintética",
      supportingRecord: "Soporte de prueba",
      lateReason: "",
      lines: input.lines.map((line) => ({ ...line, name: "Material de prueba" })),
      fingerprint: id,
      status: "APPROVED",
      decidedAt: new Date(),
      decidedAs: "HOLDER",
    });
  return reserveAs(actor, { ...input, approvalId: id, requestKey: createId() });
}
