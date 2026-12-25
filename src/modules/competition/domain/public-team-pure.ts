import { z } from "zod";

/** Un equipo como sale en las APIs públicas: por número, nunca por id. */
export const publicTeamSchema = z.object({
  number: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
});
export type PublicTeam = z.infer<typeof publicTeamSchema>;

/** Un equipo en una línea: «7 Los Héroes». */
export const teamLabel = ({ number, name }: { number: number; name: string }) =>
  `${number} ${name}`;

/** Busca equipos por id y los devuelve como salen al público; uno desconocido queda en 0. */
export function publicTeamLookup(
  teams: ReadonlyArray<PublicTeam & { id: string }>,
): (id: string) => PublicTeam {
  const byId = new Map(
    teams.map(({ id, number, name, color }) => [id, { number, name, color }] as const),
  );
  return (id) => byId.get(id) ?? { number: 0, name: "", color: null };
}
