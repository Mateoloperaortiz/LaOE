import { type Actor, asCommand, runCommand } from "@/db/tx";
import { admitPerson } from "./admission";
import { addAppointment, removeAppointment } from "./appointments";
import { addCommitteeMember, requestCommitteeRemoval, setMemberRoles } from "./committee-direction";
import { type CommitteeMembershipInput, setCommitteeMemberships } from "./committee-memberships";
import { updateCommitteeProfile } from "./committees";
import { type ConsentPurpose, type ConsentSource, recordConsent, revokeConsent } from "./consents";
import type { Override } from "./inhabilities";
import { addMacroeventDirector } from "./macroevent-seats";
import {
  anonymizePerson,
  changeMembershipStatus,
  endMembership,
  reactivateMembership,
} from "./membership";
import { type OwnContactInput, requestDeletion, setOwnPhoto, updateOwnContact } from "./own-data";
import { createPerson, updatePerson } from "./persons";
import { setRepresentative } from "./representatives";
import type { SanctionScope } from "./sanction-pure";
import { decideSanction, recordSanction, revokeSanction, type SanctionInput } from "./sanctions";
import { setPersonTags } from "./tags";
import { leaveCommittee, type ProbationInput, setProbation } from "./term-outcomes";
import { lockMembershipCycle } from "./wallet-member";

// Los comandos abren su transacción aquí, para que las acciones de página (src/app) los usen sin
// tocar src/db: cada uno es `runCommand` con auditoría y eventos en la misma transacción (ADR-012).

export const createPersonAs = asCommand(createPerson);
export const updatePersonAs = asCommand(updatePerson);
export const admitPersonAs = asCommand(admitPerson);
export const changeMembershipStatusAs = asCommand(changeMembershipStatus);
export const endMembershipAs = asCommand(endMembership);
export const reactivateMembershipAs = asCommand(reactivateMembership);
export const anonymizePersonAs = asCommand(anonymizePerson);

export function setCommitteeMembershipsAs(
  actor: Actor,
  personId: string,
  termId: string,
  rows: CommitteeMembershipInput[],
  override?: Override,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    // Antes que la fila de la membresía: sin él, este cambio se cruza con una anonimización (ADR-123).
    await lockMembershipCycle(ctx.tx, personId);
    await setCommitteeMemberships(ctx, personId, termId, rows, new Date(), override);
  });
}

export const addAppointmentAs = asCommand(addAppointment);

/** `owner` es la ficha o la mesa desde la que se quita el cargo (ADR-122). */
export const removeAppointmentAs = asCommand(removeAppointment);
export const addMacroeventDirectorAs = asCommand(addMacroeventDirector);

export function recordConsentAs(
  actor: Actor,
  personId: string,
  purpose: ConsentPurpose,
  source: ConsentSource,
): Promise<{ id: string; created: boolean }> {
  return runCommand(actor, (ctx) => recordConsent(ctx, personId, { purpose, source }));
}

export const revokeConsentAs = asCommand(revokeConsent);

export function updateOwnContactAs(
  actor: Actor & { personId: string },
  input: OwnContactInput,
): Promise<void> {
  return runCommand(actor, (ctx) => updateOwnContact(ctx, actor.personId, input));
}

export function setOwnPhotoAs(
  actor: Actor & { personId: string },
  assetId: string | null,
): Promise<void> {
  return runCommand(actor, (ctx) => setOwnPhoto(ctx, actor.personId, assetId));
}

export function requestDeletionAs(
  actor: Actor & { personId: string },
): Promise<{ created: boolean; requestedAt: Date }> {
  return runCommand(actor, (ctx) => requestDeletion(ctx, actor.personId));
}

export const setPersonTagsAs = asCommand(setPersonTags);

export function setProbationAs(
  actor: Actor,
  personId: string,
  termId: string,
  input: ProbationInput,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    // Antes de cualquier fila (ADR-127): la prueba de alguien que una importación del roster ya validó
    // espera a que esa importación confirme, en vez de tumbarla entera con T-2331.
    await lockMembershipCycle(ctx.tx, personId);
    await setProbation(ctx, personId, termId, input);
  });
}

export const leaveCommitteeAs = asCommand(leaveCommittee);

// La dirección del comité (ADR-058): `RosterActorContext` dice si el actor es ADMIN o líder técnico.

export const addCommitteeMemberAs = asCommand(addCommitteeMember);
export const setMemberRolesAs = asCommand(setMemberRoles);
export const updateCommitteeProfileAs = asCommand(updateCommitteeProfile);
export const requestCommitteeRemovalAs = asCommand(requestCommitteeRemoval);

// Faltas y sanciones (ADR-196). `scope` dice desde dónde se registra o se anula y es obligatorio
// (ADR-112, ADR-116). Registrar toma el consultivo del ciclo de membresía antes de cualquier fila: una
// suspensión cambia quién puede pasar a honorario.

export function recordSanctionAs(
  actor: Actor,
  personId: string,
  input: SanctionInput,
  scope: SanctionScope,
): Promise<{ id: string }> {
  return runCommand(actor, async (ctx) => {
    await lockMembershipCycle(ctx.tx, personId);
    return recordSanction(ctx, personId, input, scope);
  });
}

/** El aval de la VP de Gestión Humana a una falta por avalar (ADR-196). */
export const decideSanctionAs = asCommand(decideSanction);
export const revokeSanctionAs = asCommand(revokeSanction);

// Representación ante la Asamblea Directiva.

export const setRepresentativeAs = asCommand(setRepresentative);
