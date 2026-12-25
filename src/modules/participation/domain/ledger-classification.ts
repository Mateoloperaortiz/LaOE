import { type SQL, type SQLWrapper, sql } from "drizzle-orm";
import { GAMER_GAMES, type GamerGame } from "../gamer-types";

/** El mismo origen legado decide la exclusión GH y la inclusión en Más gamer. */
export function legacyGamerKind(column: SQLWrapper): SQL<GamerGame | null> {
  return sql<GamerGame | null>`case upper(trim(coalesce(${column}, '')))
    when 'WORDLE' then 'WORDLE'
    when 'GAME2048' then 'GAME2048'
    when '2048' then 'GAME2048'
    when 'SUDOKU' then 'SUDOKU'
    when 'PANAL' then 'PANAL'
    else null end`;
}

/** Contaron en GH hasta la separación (ADR-131); los demás de `GAMER_GAMES` nunca cuentan. */
const GAMES_BEFORE_SPLIT = [
  "WORDLE",
  "GAME2048",
  "SUDOKU",
  "PANAL",
] as const satisfies readonly GamerGame[];
const NEVER_COUNTED_GAMES = GAMER_GAMES.filter(
  (game) => !(GAMES_BEFORE_SPLIT as readonly GamerGame[]).includes(game),
);

/** Literales y no parámetros: el fragmento también vive en un `case when` del select. */
function originKindIn(games: readonly GamerGame[]): SQL {
  return sql`origin.kind::text in (${sql.raw(games.map((game) => `'${game}'`).join(", "))})`;
}

/** Una reversión pertenece a la misma competencia que su entrada original. */
function originIsNot(condition: SQL): SQL {
  return sql`not exists (
  select 1 from point_entry origin
  where origin.id = coalesce(point_entry.reversal_of_id, point_entry.id)
    and (${condition})
)`;
}

const notNeverCountedGame = originIsNot(originKindIn(NEVER_COUNTED_GAMES));

const notGameBeforeSplit = originIsNot(sql`${originKindIn(GAMES_BEFORE_SPLIT)}
      or (origin.kind::text = 'LEGACY' and ${legacyGamerKind(sql`origin.legacy_type`)} is not null)`);

/** Separa los juegos en todos los semestres, también en los que `ghPointCondition` deja mezclados. */
export const strictGhPointCondition = sql`(${notNeverCountedGame} and ${notGameBeforeSplit})`;

/**
 * Una sola clasificación para todos los saldos GH. El puntaje interno de los juegos conserva su
 * historial. No se adivina el origen de un ajuste por su motivo.
 */
export const ghPointCondition = sql`(
  ${notNeverCountedGame}
  and (
  exists (select 1 from term historical_term
    where historical_term.id = point_entry.term_id and not historical_term.game_points_separated)
  or ${notGameBeforeSplit}
))`;
