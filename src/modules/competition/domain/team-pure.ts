import { z } from "zod";

/** Un equipo como sale en las APIs públicas: por número, nunca por id. */
export const publicTeamSchema = z.object({
  number: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
});
export type PublicTeam = z.infer<typeof publicTeamSchema>;

/** Un equipo con lo que hace falta para reconocerlo en una hoja pegada. */
export interface NumberedTeam {
  id: string;
  number: number;
  name: string;
}

export type TeamName = Pick<NumberedTeam, "number" | "name">;

/** Un equipo en una línea: «7 Los Héroes». */
export const teamLabel = ({ number, name }: TeamName) => `${number} ${name}`;

/** Solo el número y el nombre de un equipo; uno que no aparece queda en 0. */
export const numberAndName = (team: TeamName | undefined): TeamName => ({
  number: team?.number ?? 0,
  name: team?.name ?? "",
});

/** Busca equipos por id y los devuelve como salen al público; uno desconocido queda en 0. */
export function publicTeamLookup(
  teams: ReadonlyArray<PublicTeam & { id: string }>,
): (id: string) => PublicTeam {
  const byId = new Map(
    teams.map(({ id, number, name, color }) => [id, { number, name, color }] as const),
  );
  return (id) => byId.get(id) ?? { number: 0, name: "", color: null };
}
