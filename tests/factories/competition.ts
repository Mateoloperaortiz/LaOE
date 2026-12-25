import { SYSTEM_ACTOR } from "@/db/tx";
import {
  type CompetitionActor,
  createCompetitionAs,
  createTeamAs,
  saveBaseAs,
} from "@/modules/competition";
import { addMacroeventDirectorAs } from "@/modules/people";
import { seedEdition, seedEvent, seedVeteran } from "./index";

/** Quien opera la competencia. */
export function gamesAdmin(personId: string): CompetitionActor {
  return { personId, isAdmin: true, ip: null };
}

/** Un miembro sin permiso de ADMIN: lo que pueda hacer sale de su papel en la competencia. */
export function gamesMember(personId: string): CompetitionActor {
  return { personId, isAdmin: false, ip: null };
}

/** La edición 2026 de Días EAFIT. */
export async function seedDiasEdition(eventSlug = "dias-eafit"): Promise<string> {
  const eventId = await seedEvent(eventSlug, "Días EAFIT", { publicationStatus: "PUBLISHED" });
  return seedEdition(eventId, "2026", "2026", { startsAt: new Date("2026-09-28T13:00:00Z") });
}

/** The Games 2026 en su edición de Días EAFIT, todavía sin equipos ni bases. */
export async function seedTheGames(
  actor: CompetitionActor,
): Promise<{ id: string; editionId: string }> {
  const editionId = await seedDiasEdition();
  const { id } = await createCompetitionAs(actor, {
    editionId,
    slug: "the-games-2026",
    name: "The Games 2026",
  });
  return { id, editionId };
}

/** Equipos numerados desde el 1, «Equipo 1», «Equipo 2»…; devuelve sus ids en ese orden. */
export async function seedTeams(
  actor: CompetitionActor,
  competitionId: string,
  count: number,
): Promise<string[]> {
  const teams: string[] = [];
  for (let number = 1; number <= count; number++) {
    const { id } = await createTeamAs(actor, competitionId, { number, name: `Equipo ${number}` });
    teams.push(id);
  }
  return teams;
}

/**
 * El campo del tamaño de la competencia de verdad: 30 equipos y 15 bases por jornada, «Base 1» a
 * «Base 15» el jueves y «Base 16» a «Base 30» el viernes, con la quinta y la décima de cada una de
 * inflables.
 */
export async function seedField(actor: CompetitionActor, competitionId: string) {
  const teams = await seedTeams(actor, competitionId, 30);
  const bases: Record<1 | 2, string[]> = { 1: [], 2: [] };
  for (const day of [1, 2] as const) {
    for (let i = 0; i < 15; i++) {
      const { id } = await saveBaseAs(actor, competitionId, null, {
        day,
        orderIndex: i,
        name: `Base ${(day - 1) * 15 + i + 1}`,
        kind: i === 4 || i === 9 ? "MACRO" : "NORMAL",
      });
      bases[day].push(id);
    }
  }
  return { teams, bases };
}

/** Un veterano con la Dirección de The Games en esa edición; devuelve su id. */
export async function seedDirector(
  email: string,
  editionId: string,
  termId: string,
): Promise<string> {
  const personId = await seedVeteran(email);
  await addMacroeventDirectorAs(SYSTEM_ACTOR, {
    editionId,
    termId,
    personId,
    roleCode: "THE_GAMES",
  });
  return personId;
}

/**
 * La hoja con que se reparten los poderes: cinco tarjetas por equipo, tres el jueves y dos el viernes a
 * los impares, dos y tres a los pares. Los tipos se repiten entre equipos.
 */
export function powerSheet(teams: number): string {
  return Array.from({ length: teams }, (_, index) => index + 1)
    .flatMap((n) => [
      `${n}\tMultiplicador x2\tjueves`,
      `${n}\tCambio de resultados\tjueves`,
      n % 2 === 1 ? `${n}\tCancelar poder\tjueves` : `${n}\tx2\tviernes`,
      `${n}\t1 min tarde\tviernes`,
      `${n}\tUn jugador menos\tviernes`,
    ])
    .join("\n");
}
