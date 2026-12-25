import { redirect } from "next/navigation";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { listMyCompetitionRoles, type MyCompetitionRole } from "@/modules/competition";
import { type Actor, hasPermission, requireActor } from "@/modules/identity";
import {
  type BoardSeat,
  COMMITTEE_CAPABILITIES,
  type CommitteeCapability,
  type CommitteeRef,
  canParticipate,
  listCommitteesByIds,
  listMyCommitteeCapabilities,
  type SeatAuthority,
  seatsDecidedBy,
} from "@/modules/people";
import {
  type GroupRef,
  hasCmlMembershipInTerm,
  isCafMember,
  isCapMember,
  leadsWorkCommittee,
  listMyGroupRoles,
} from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { decidesAs, holdsPresidency } from "./seats";

// Roles del área de administración (ADR-036, ADR-058, ADR-089). `identity` no conoce grupos ni
// cargos, así que la composición vive aquí y no en un guard del módulo.

interface CommitteeAccessRef {
  committee: CommitteeRef;
  /** Unión de las capacidades: todas para el líder técnico, las de sus cargos para la dirección. */
  capabilities: CommitteeCapability[];
  isLeader: boolean;
}

export interface AdminAreaRoles {
  actor: Actor;
  isAdmin: boolean;
  isBoard: boolean;
  /** VP administrativa vigente: acceso limitado al inventario. */
  managesInventory: boolean;
  /**
   * Los cargos de la junta por los que decide avales (ADR-195): como titular o como Presidencia que
   * suple a una VP ausente.
   */
  boardSeats: Array<{ seat: BoardSeat; as: SeatAuthority }>;
  /** CML vigente (o la VP): entrega y recibe inventario desde el modo de campo (ADR-191). */
  operatesInventory: boolean;
  /** La Presidencia y quien está en el CAP leen la bitácora del CAP (ADR-197). */
  readsCapLog: boolean;
  isCafMember: boolean;
  /** Quien lidera el Athletic en el semestre maneja sus pronósticos. */
  leadsAthletic: boolean;
  /** Semestre ya consultado para componer navegación sin repetir la lectura. */
  currentTermId: string | null;
  /** Comités con permiso técnico `COMMITTEE_LEADER`. */
  ledCommittees: CommitteeRef[];
  /** Comités donde el actor tiene alguna capacidad, por permiso o por cargo, en el orden del nombre. */
  committees: CommitteeAccessRef[];
  ledGroups: GroupRef[];
  evaluatedGroups: GroupRef[];
  /** Competencias de The Games donde opera o juzga. */
  competitions: MyCompetitionRole[];
  /** Alguna razón para estar en el admin. */
  any: boolean;
}

const NO_ROLES: Omit<AdminAreaRoles, "actor"> = {
  isAdmin: false,
  isBoard: false,
  managesInventory: false,
  boardSeats: [],
  operatesInventory: false,
  readsCapLog: false,
  isCafMember: false,
  leadsAthletic: false,
  currentTermId: null,
  ledCommittees: [],
  committees: [],
  ledGroups: [],
  evaluatedGroups: [],
  competitions: [],
  any: false,
};

/** Un comité que lidera y a la vez dirige por un cargo aparece una vez, con todas las capacidades. */
function mergeCommitteeAccess(
  led: CommitteeRef[],
  directed: Awaited<ReturnType<typeof listMyCommitteeCapabilities>>,
): CommitteeAccessRef[] {
  const ledIds = new Set(led.map((committee) => committee.id));
  return [
    ...led.map((committee) => ({
      committee,
      capabilities: [...COMMITTEE_CAPABILITIES],
      isLeader: true,
    })),
    ...directed
      .filter((item) => !ledIds.has(item.committee.id))
      .map(({ committee, capabilities }) => ({ committee, capabilities, isLeader: false })),
  ].sort((a, b) => a.committee.name.localeCompare(b.committee.name));
}

export async function adminAreaRoles(actor: Actor): Promise<AdminAreaRoles> {
  // En licencia solo queda la dirección de su comité (Regl. art. 27 par. 6; ADR-060): sin permisos,
  // junta ni grupos, que ADR-046 suspende.
  const onLeave = actor.membershipStatus === "ON_LEAVE";
  if (!canParticipate(actor.membershipStatus) && !onLeave) return { actor, ...NO_ROLES };
  const { isAdmin, personId } = actor;
  const isBoard = hasPermission(actor, "BOARD");
  const term = await getCurrentTerm();
  const activeTerm = onLeave ? null : term;
  const inActiveTerm = async (check: (personId: string, termId: string) => Promise<boolean>) =>
    activeTerm !== null && check(personId, activeTerm.id);
  const boardSeats = activeTerm ? await seatsDecidedBy(personId, activeTerm.id) : [];
  // El inventario es de quien decide por la VP Administrativa: la titular o, sin VP activa en el
  // término, la Presidencia (ADR-193).
  const managesInventory = decidesAs({ boardSeats }, "VP_ADMIN");
  const operatesInventory = managesInventory || (await inActiveTerm(hasCmlMembershipInTerm));
  const readsCapLog = holdsPresidency({ boardSeats }) || (await inActiveTerm(isCapMember));
  const inCaf = await inActiveTerm(isCafMember);
  const leadsAthletic = await inActiveTerm((person, termId) =>
    leadsWorkCommittee(person, termId, "ATHLETIC"),
  );
  const ledCommittees = isAdmin
    ? []
    : await listCommitteesByIds(
        actor.permissions.flatMap((item) =>
          item.code === "COMMITTEE_LEADER" && item.committeeId ? [item.committeeId] : [],
        ),
      );
  const [groups, directed] =
    !isAdmin && term
      ? await Promise.all([
          onLeave ? { leads: [], evaluates: [] } : listMyGroupRoles(personId, term.id),
          listMyCommitteeCapabilities(personId, term.id),
        ])
      : [{ leads: [], evaluates: [] }, []];
  const committees = mergeCommitteeAccess(ledCommittees, directed);
  // ADMIN ya ve todo; en licencia no se opera The Games.
  const competitions = isAdmin || onLeave ? [] : await listMyCompetitionRoles(actor);
  return {
    actor,
    isAdmin,
    isBoard,
    managesInventory,
    boardSeats,
    operatesInventory,
    readsCapLog,
    isCafMember: inCaf,
    leadsAthletic,
    currentTermId: term?.id ?? null,
    ledCommittees,
    committees,
    ledGroups: groups.leads,
    evaluatedGroups: groups.evaluates,
    competitions,
    any:
      isAdmin ||
      isBoard ||
      boardSeats.length > 0 ||
      operatesInventory ||
      readsCapLog ||
      inCaf ||
      leadsAthletic ||
      committees.length > 0 ||
      groups.leads.length > 0 ||
      groups.evaluates.length > 0 ||
      competitions.length > 0,
  };
}

/** Para el layout y las páginas del admin: quien no tiene ningún rol vuelve a Mi OE. */
export async function requireAdminAreaRoles(nextPath: string): Promise<AdminAreaRoles> {
  const actor = await requireActor(nextPath);
  const roles = await adminAreaRoles(actor);
  if (!roles.any) {
    redirect("/app");
  }
  return roles;
}

/**
 * Cualquier rol del admin y el actor del comando en un paso: para las actions donde quién puede lo
 * decide el dominio, por el cargo.
 */
export async function requireAreaContext(returnTo: string): Promise<CommandActor> {
  return actorContext((await requireAdminAreaRoles(returnTo)).actor);
}
