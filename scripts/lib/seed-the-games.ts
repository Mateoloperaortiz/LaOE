import { and, asc, eq, like } from "drizzle-orm";
import {
  assignStaffAs,
  type CompetitionActor,
  createAnnouncementAs,
  createCompetitionAs,
  createExtraAs,
  createMarketAs,
  createTeamAs,
  deliverPowerGrantsAs,
  formatTeamCode,
  generateDayScheduleAs,
  getCompetitionBySlug,
  getLiveRotations,
  grantStartingCreditsAs,
  importCaptainsAs,
  importPowerGrantsAs,
  issueTeamCodesAs,
  POWER_TYPES,
  saveBaseAs,
  setCaptainsVisibilityAs,
  setCompetitionStatusAs,
  setMarketOpenAs,
  updateCompetitionSettingsAs,
} from "@/modules/competition";
import { membership, person } from "@/modules/people/schema";
import { logger } from "@/shared/log";
import { ADMIN_EMAIL, type Db, demoEditionId, personByEmail } from "./seed-common";

// Ensayo sintético de The Games (ADR-089, ADR-091) para desarrollo y staging, sobre la edición
// «prueba» de Días EAFIT que siembra el seed. Tiene 30 equipos con dos capitanes sintéticos cada
// uno, publicados en la vitrina (ADR-095), 15 bases por jornada (la 5 y la 10 son inflables), las
// dos jornadas generadas, la rúbrica de The Challenge, apuestas con 1000 puntos, un anuncio, el
// reparto de poderes (ADR-098), un operador y dos jueces demo. El ensayo de producción usa el mismo
// armado sin capitanes. Queda en vivo para verse en la vitrina con `?c=ensayo-the-games`. Se crea
// con los comandos del dominio, así que todo queda auditado. Idempotente por slug; nunca corre en
// producción.

export const THE_GAMES_REHEARSAL_SLUG = "ensayo-the-games";
const COLORS = ["#a53420", "#40658a", "#e3a419", "#8cbcd0", "#82261a", "#b89343"];
const MACRO_ORDERS = new Set([4, 9]);
const TEAMS = Array.from({ length: 30 }, (_, index) => index + 1);

async function demoStaff(db: Db, count: number): Promise<string[]> {
  const rows = await db
    .select({ id: person.id })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(and(like(person.email, "oe.demo.__@eafit.edu.co"), eq(membership.status, "ACTIVE")))
    .orderBy(asc(person.email))
    .limit(count);
  return rows.map((row) => row.id);
}

interface RehearsalInput {
  editionId: string;
  actor: CompetitionActor;
  slug: string;
  name: string;
  rotationsPerDay?: number;
  operatorId?: string | null;
  /** El juez i va a la base 1 de la jornada i+1. */
  judgeIds?: ReadonlyArray<string | undefined>;
  /** Dos capitanes sintéticos por equipo, publicados; el ensayo de producción no los lleva. */
  captains?: boolean;
}

async function createTeams(actor: CompetitionActor, id: string): Promise<void> {
  for (const number of TEAMS) {
    await createTeamAs(actor, id, {
      number,
      name: `Equipo de ensayo ${number}`,
      color: COLORS[number % COLORS.length] ?? null,
    });
  }
}

/** Capitanes sintéticos, pegados como la hoja de la OE: Equipo, Nombre y Celular. */
const captainsSheet = () =>
  TEAMS.flatMap((number) => {
    const phone = `300000${String(number).padStart(2, "0")}`;
    return [
      `${number}\tAna de ensayo ${number}\t${phone}01`,
      `${number}\tLuis de ensayo ${number}\t${phone}02`,
    ];
  }).join("\n");

/** Las quince bases de una jornada, en orden. */
async function createDayBases(actor: CompetitionActor, id: string, day: 1 | 2): Promise<string[]> {
  const ids: string[] = [];
  for (let orderIndex = 0; orderIndex < 15; orderIndex++) {
    const macro = MACRO_ORDERS.has(orderIndex);
    const base = await saveBaseAs(actor, id, null, {
      day,
      orderIndex,
      name: `${macro ? "Inflable" : "Base"} ${orderIndex + 1}`,
      kind: macro ? "MACRO" : "NORMAL",
    });
    ids.push(base.id);
  }
  return ids;
}

/** El reparto de poderes, pegado como la hoja de los líderes: 5 tarjetas por equipo, 3/2 en los
 *  impares y 2/3 en los pares, con los tipos rotando. */
const powerGrantsSheet = () =>
  TEAMS.flatMap((number) => {
    const thursday = number % 2 === 1 ? 3 : 2;
    return [0, 1, 2, 3, 4].map((card) => {
      const power = POWER_TYPES[(number + card) % POWER_TYPES.length];
      return `${number}\t${power}\t${card < thursday ? "jueves" : "viernes"}`;
    });
  }).join("\n");

/** Un mercado abierto sobre el primer inflable que viene. */
async function openFirstMarket(actor: CompetitionActor, id: string): Promise<void> {
  const { next } = await getLiveRotations(id);
  const inflable = next?.matchups.find((matchup) => matchup.base.kind === "MACRO");
  if (!inflable) return;
  const market = await createMarketAs(actor, id, {
    title: `¿Quién gana ${inflable.base.name} en la rotación 1?`,
    teamIds: [inflable.teamA.id, inflable.teamB.id],
  });
  await setMarketOpenAs(actor, id, market.id, true);
}

/** Arma una competencia de ensayo completa y en vivo, con los comandos del dominio. Devuelve su id y
 *  los códigos de los equipos, que solo se ven esta vez. */
export async function buildTheGamesRehearsal(
  input: RehearsalInput,
): Promise<{ id: string; codes: string[] }> {
  const { actor } = input;
  const { id } = await createCompetitionAs(actor, {
    editionId: input.editionId,
    slug: input.slug,
    name: input.name,
    isRehearsal: true,
  });
  await updateCompetitionSettingsAs(actor, id, {
    name: input.name,
    firstDayOn: "2026-10-01",
    secondDayOn: "2026-10-02",
    bettingEnabled: true,
    startingCredits: 1000,
  });
  await createTeams(actor, id);
  if (input.captains) {
    await importCaptainsAs(actor, id, { text: captainsSheet() });
    await setCaptainsVisibilityAs(actor, id, true);
  }
  const bases = {
    1: await createDayBases(actor, id, 1),
    2: await createDayBases(actor, id, 2),
  };
  if (input.operatorId) {
    await assignStaffAs(actor, id, { personId: input.operatorId, role: "OPERATOR" });
  }
  for (const day of [1, 2] as const) {
    const personId = input.judgeIds?.[day - 1];
    const baseId = bases[day][0];
    if (personId && baseId) await assignStaffAs(actor, id, { personId, role: "JUDGE", baseId });
  }
  await createExtraAs(actor, id, {
    name: "Competencia de talentos",
    day: 1,
    kind: "THE_CHALLENGE_RUBRIC",
  });
  await createAnnouncementAs(actor, id, {
    message: "Esto es un ensayo de The Games: los equipos y los resultados son de prueba.",
    level: "INFO",
  });
  const rotations = input.rotationsPerDay ?? 15;
  await generateDayScheduleAs(actor, id, { day: 1, rotations, plannedMinutes: 20 });
  await generateDayScheduleAs(actor, id, { day: 2, rotations, plannedMinutes: 45 });
  await importPowerGrantsAs(actor, id, { text: powerGrantsSheet() });
  await deliverPowerGrantsAs(actor, id, { day: 1 });
  await grantStartingCreditsAs(actor, id);
  await openFirstMarket(actor, id);
  await setCompetitionStatusAs(actor, id, "LIVE");
  const issued = await issueTeamCodesAs(actor, id, false);
  return { id, codes: issued.map((item) => `${item.number}: ${formatTeamCode(item.code)}`) };
}

/** Siembra el ensayo; si ya existe, no toca nada. Devuelve el id de la competencia. */
export async function seedTheGames(
  db: Db,
  options: { rotationsPerDay?: number } = {},
): Promise<string | null> {
  const existing = await getCompetitionBySlug(THE_GAMES_REHEARSAL_SLUG);
  if (existing) {
    logger.info({ slug: existing.slug }, "ensayo de The Games ya sembrado");
    return existing.id;
  }
  const editionId = await demoEditionId(db);
  const admin = await personByEmail(db, ADMIN_EMAIL);
  if (!editionId || !admin) {
    logger.warn(
      "sin la edición «prueba» de Días EAFIT o sin el ADMIN demo: no se siembra The Games",
    );
    return null;
  }
  const [operatorId, judgeOne, judgeTwo] = await demoStaff(db, 3);
  const { id, codes } = await buildTheGamesRehearsal({
    editionId,
    // Un script no tiene request: el ADMIN de la semilla va sin IP.
    actor: { personId: admin.id, isAdmin: true, ip: null },
    slug: THE_GAMES_REHEARSAL_SLUG,
    name: "Ensayo de The Games",
    rotationsPerDay: options.rotationsPerDay ?? 15,
    operatorId: operatorId ?? null,
    judgeIds: [judgeOne, judgeTwo],
    captains: true,
  });
  // Los códigos se muestran una sola vez, también aquí: son de ensayo y sirven para probar apuestas.
  logger.info(
    { slug: THE_GAMES_REHEARSAL_SLUG, competitionId: id, codes },
    "ensayo de The Games sembrado",
  );
  return id;
}
