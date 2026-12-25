import { type CompetitionActor, createCompetitionAs } from "@/modules/competition";
import { seedEdition, seedEvent } from "./index";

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
