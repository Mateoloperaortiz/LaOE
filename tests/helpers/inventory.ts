import { runCommand } from "@/db/tx";
import { createItemAs, setReservationGrantAs } from "@/modules/inventory";
import { listLogisticsSources } from "@/modules/people";
import { updateOwnContact } from "@/modules/people/domain/own-data";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedTerm,
  seedVeteran,
  seedWorkGroup,
  seedWorkGroupMembership,
} from "../factories";
import { actor } from "../factories/actor";
import { seedAppointee } from "../factories/appointee";

/** Quien cambia la dirección logística: ese comando pregunta además si es ADMIN, y acá no lo es. */
export const manager = (personId: string) => ({ ...actor(personId), isAdmin: false });

/** La VP, un comité con logística que puede reservar, su delegado con carnet y quien entrega por el CML. */
export async function inventoryWorld() {
  const termId = await seedTerm("2026-2");
  const vp = await seedAppointee("vp.inventario.sintetica@eafit.edu.co", termId, "VP_ADMIN");
  const committeeId = await seedCommittee("materiales-sinteticos", "Comité sintético");
  const director = await seedVeteran("director.inventario.sintetico@eafit.edu.co");
  await seedCommitteeMembership(director, committeeId, termId, "LOGISTICA");
  const delegate = await seedMember("delegado.inventario.sintetico@eafit.edu.co");
  await seedCommitteeMembership(delegate, committeeId, termId);
  const cml = await seedMember("cml.inventario.sintetico@eafit.edu.co");
  const group = await seedWorkGroup(termId, "CML sintético", {
    kind: "WORK_COMMITTEE",
    code: "CML",
    leaderPersonId: vp,
  });
  await seedWorkGroupMembership(group, cml);
  const [source] = await listLogisticsSources(director);
  if (!source) throw new Error("Falta el cargo logístico de prueba");
  const ref = { sourceKind: source.kind, sourceId: source.id };
  await setReservationGrantAs(actor(vp), { ...ref, enabled: true });
  await runCommand(actor(delegate), (ctx) =>
    updateOwnContact(ctx, delegate, { cardUid: "00112233", phone: "", personalEmail: "" }),
  );
  return { termId, vp, committeeId, director, delegate, cml, source, ref };
}

export function seedCables(vp: string, total = 10) {
  return createItemAs(actor(vp), {
    name: "Cables sintéticos",
    mode: "QUANTITY",
    total,
    location: "Bodega sintética",
    box: "Caja A",
  });
}
