import "server-only";
import { notFound, redirect } from "next/navigation";
import { sessionActorContext } from "@/app/_lib/actor";
import {
  type CompetitionActor,
  type CompetitionRoles,
  type CompetitionRow,
  competitionRoles,
  getCompetition,
} from "@/modules/competition";
import { type Actor, requireActor } from "@/modules/identity";
import { canParticipate } from "@/modules/people";

// Quién entra a The Games en el admin (ADR-089): ADMIN, la Dirección de The Games de la edición,
// los operadores y los jueces asignados. El dominio de `competition` lo vuelve a leer dentro de
// cada transacción; esto decide quién entra a las pantallas, a la tabla en vivo y al modo de campo
// del celular.

interface CompetitionEntry {
  competition: CompetitionRow;
  roles: CompetitionRoles;
  /** Operador o juez de alguna base. */
  staff: boolean;
}

interface CompetitionAccess extends CompetitionEntry {
  actor: Actor;
  /** El actor que reciben los comandos, con la IP del request para la auditoría (ADR-082). */
  commandActor: () => Promise<CompetitionActor>;
}

/**
 * La competencia y lo que el actor puede hacer en ella, sin redirigir: las páginas pasan por los
 * `require…` de abajo; las rutas de datos (ADR-179) y el celular responden con su código. `null` si
 * la competencia no existe.
 */
export async function competitionEntryFor(
  actor: Actor,
  competitionId: string,
): Promise<CompetitionEntry | null> {
  const competition = await getCompetition(competitionId);
  if (!competition) return null;
  const roles = canParticipate(actor.membershipStatus)
    ? await competitionRoles(actor, competition.id)
    : { operator: false, judgeBaseIds: [] };
  return { competition, roles, staff: roles.operator || roles.judgeBaseIds.length > 0 };
}

async function competitionAccess(
  competitionId: string,
  returnTo: string,
): Promise<CompetitionAccess> {
  const actor = await requireActor(returnTo);
  const entry = await competitionEntryFor(actor, competitionId);
  if (!entry) notFound();
  return { ...entry, actor, commandActor: () => sessionActorContext(actor) };
}

/** Operador de la competencia; si no lo es, a su pantalla de juez o fuera del admin. */
export async function requireCompetitionOperator(
  competitionId: string,
  returnTo: string,
): Promise<CompetitionAccess> {
  const result = await competitionAccess(competitionId, returnTo);
  if (!result.roles.operator) {
    redirect(
      result.roles.judgeBaseIds.length > 0 ? `/admin/the-games/${competitionId}/juez` : "/admin",
    );
  }
  return result;
}

/** Operador o juez de la competencia. */
export async function requireCompetitionStaff(
  competitionId: string,
  returnTo: string,
): Promise<CompetitionAccess> {
  const result = await competitionAccess(competitionId, returnTo);
  if (!result.staff) redirect("/admin");
  return result;
}
