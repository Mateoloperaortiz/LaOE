import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POINT_PATHS } from "@/app/_lib/point-routes";
import { closeDb } from "@/db/client";
import { adjustPointsAs, collectionFor, unseenBadgesFor } from "@/modules/participation";
import type { achievement } from "@/modules/participation/schema";
import { t } from "@/shared/copy";
import type { MobileScreen } from "@/shared/mobile-screen";
import {
  seedBooster,
  seedChallenge,
  seedConsent,
  seedMember,
  seedOccasion,
  seedSpecialBadge,
  seedTerm,
  seedAchievement as seedUnlocked,
  seedVeteran,
} from "../factories";
import { memberActor } from "../factories/actor";
import { enableGamification } from "../helpers/gamification";
import { type CountedQuery, countQueries } from "../helpers/queries";
import { type AnyElement, elements } from "../helpers/react-tree";
import { session } from "../helpers/session";
import { truncateAll } from "./db";

// La pestaña GH Points de Mi OE (ADR-035, ADR-067): el puesto propio, el top 10 del tablero elegido
// y el diálogo de las insignias sin ver. Lo que la vista muestra se fija primero, y después cuánto
// lee para armarlo.

vi.mock("@/modules/identity/current", () => import("../helpers/current-actor"));

const { default: GhPointsPage } = await import("@/app/app/gh-points/page");
const { GET } = await import("@/app/api/mobile/screen/route");

/** Lo que la app recibe al pedir una ruta con la sesión puesta. */
async function mobileScreen(path: string): Promise<MobileScreen> {
  const response = await GET(new Request(`https://example.org/api/mobile/screen?path=${path}`));
  return response.json();
}

async function render(personId: string, search: Record<string, string> = {}) {
  session.actor = memberActor(personId);
  return GhPointsPage({ params: Promise.resolve({}), searchParams: Promise.resolve(search) });
}

/** Lo que la vista muestra del puesto, del tablero y del diálogo de insignias. */
function shown(tree: Awaited<ReturnType<typeof render>>) {
  const all = elements(tree);
  const position = all.find((item) => "data-puesto" in item.props);
  const list = all.find((item) => item.type === "ol");
  const rows = list
    ? elements(list.props.children as AnyElement).filter((item) => item.type === "li")
    : [];
  const dialog = all.find((item) => "unseen" in item.props);
  return {
    position: position?.props["data-puesto"],
    text: position?.props.children,
    board: rows.map((row) => {
      const [numeral, name, total] = elements(row.props.children as AnyElement);
      return [
        numeral?.props.value,
        name?.props.children,
        total?.props.children,
        row.props["aria-current"] === "true",
      ];
    }),
    unseen: dialog?.props.unseen,
  };
}

interface Cast {
  termId: string;
  newcomers: string[];
  withoutPoints: string;
  veterans: string[];
}

/** Doce nuevos con puntos (dos empatados arriba), uno sin puntos y dos veteranas con puntos. */
async function seedBoards(): Promise<Cast> {
  const termId = await seedTerm();
  const admin = await seedVeteran("admin@test.dev", { firstName: "Admin", lastName: "Veterano" });
  const give = (personId: string, points: number) =>
    adjustPointsAs(
      { personId: admin, ip: null },
      { personId, termId, points, reason: "bono de prueba" },
    );
  const newcomers: string[] = [];
  for (const [index, points] of [90, 90, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25].entries()) {
    const personId = await seedMember(`nuevo${index}@test.dev`, {
      firstName: "Nuevo",
      lastName: String.fromCharCode(65 + index),
    });
    await give(personId, points);
    newcomers.push(personId);
  }
  const withoutPoints = await seedMember("nuevo.sin@test.dev", {
    firstName: "Sin",
    lastName: "Puntos",
  });
  const veterans: string[] = [];
  for (const [index, points] of [80, 20].entries()) {
    const personId = await seedVeteran(`veterana${index}@test.dev`, {
      firstName: "Veterana",
      lastName: String.fromCharCode(65 + index),
    });
    await give(personId, points);
    veterans.push(personId);
  }
  return { termId, newcomers, withoutPoints, veterans };
}

const TOP_NEW = [
  [1, "Nuevo A", "90"],
  [1, "Nuevo B", "90"],
  [3, "Nuevo C", "70"],
  [4, "Nuevo D", "65"],
  [5, "Nuevo E", "60"],
  [6, "Nuevo F", "55"],
  [7, "Nuevo G", "50"],
  [8, "Nuevo H", "45"],
  [9, "Nuevo I", "40"],
  [10, "Nuevo J", "35"],
] as const;

const rankText = (rank: number, total: number) =>
  `${t("T-559")}: ${t("T-540", { puesto: rank, total })}`;

let badgeCounter = 0;

/** Un logro de la persona sobre una insignia propia de la prueba. */
async function seedAchievement(
  personId: string,
  termId: string,
  occasionId: string,
  overrides: Partial<typeof achievement.$inferInsert> & { active?: boolean } = {},
) {
  badgeCounter += 1;
  const { active = true, ...rest } = overrides;
  const name = `Insignia de la vista ${badgeCounter}`;
  const badgeId = await seedSpecialBadge(
    `vista-${String(badgeCounter).padStart(3, "0")}`,
    { occasionId },
    { name, active },
  );
  const id = await seedUnlocked(personId, badgeId, termId, {
    unlockedAt: new Date(Date.parse("2026-03-02T19:00:00.000Z") + badgeCounter * 60_000),
    ...rest,
  });
  return { badge: { id: badgeId, name }, achievement: { id } };
}

/** Dos logros sin ver (uno con booster) y los cuatro que el diálogo no muestra, más uno ajeno. */
async function seedUnseen(personId: string, otherId: string, termId: string) {
  const { id: occasionId } = await seedOccasion(termId, { title: "Ocasión de la insignia" });
  const first = await seedAchievement(personId, termId, occasionId);
  await seedBooster(personId, termId, "PLUS_100", { sourceAchievementId: first.achievement.id });
  await seedAchievement(personId, termId, occasionId, { seenAt: new Date() });
  await seedAchievement(personId, termId, occasionId, { historical: true });
  await seedAchievement(personId, termId, occasionId, {
    revokedAt: new Date(),
    revokeReason: "Retiro de prueba",
  });
  await seedAchievement(personId, termId, occasionId, { active: false });
  const second = await seedAchievement(personId, termId, occasionId);
  await seedAchievement(otherId, termId, occasionId);
  return [
    {
      achievementId: first.achievement.id,
      name: first.badge.name,
      family: "SPECIAL",
      level: 1,
      boosterKind: "PLUS_100",
    },
    {
      achievementId: second.achievement.id,
      name: second.badge.name,
      family: "SPECIAL",
      level: 1,
      boosterKind: null,
    },
  ];
}

describe("GH Points: lo que la vista muestra", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("la app móvil ofrece los retos publicados y solo los boosters e insignias de quien consulta", async () => {
    await enableGamification();
    const termId = await seedTerm();
    const personId = await seedMember("recompensas-movil@example.org");
    const otherId = await seedMember("recompensas-otra@example.org");
    await seedConsent(personId);
    session.actor = memberActor(personId);
    const challenge = await seedChallenge(termId, { title: "Reto publicado" });
    const draft = await seedChallenge(termId, { title: "Reto en borrador", status: "DRAFT" });
    const ownBooster = await seedBooster(personId, termId);
    const otherBooster = await seedBooster(otherId, termId);
    const { id: occasionId } = await seedOccasion(termId);
    const own = await seedAchievement(personId, termId, occasionId);
    const other = await seedAchievement(otherId, termId, occasionId);
    const [challenges, boosters, badges] = await Promise.all(
      POINT_PATHS.slice(1).map(mobileScreen),
    );
    const challengePaths = challenges?.sections.flatMap((section) =>
      section.rows.map((row) => row.href),
    );
    expect(challenges?.links?.map((link) => link.href)).toEqual(POINT_PATHS);
    expect(challengePaths).toContain(`${POINT_PATHS[1]}/${challenge}`);
    expect(challengePaths).not.toContain(`${POINT_PATHS[1]}/${draft}`);
    expect(boosters?.sections.find((section) => section.id === ownBooster)?.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: expect.objectContaining({ id: "rewards.booster" }) }),
      ]),
    );
    expect(boosters?.sections.some((section) => section.id === otherBooster)).toBe(false);
    const emblems = badges?.sections.find((section) => section.id === "special")?.rows;
    expect(emblems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: own.badge.name,
          emblem: expect.objectContaining({ unlocked: true }),
        }),
      ]),
    );
    expect(emblems?.some((row) => row.title === other.badge.name)).toBe(false);
  });

  it("un nuevo ve su puesto y el top 10 de su tablero, con los empates y su fila marcada", async () => {
    const cast = await seedBoards();

    const view = shown(await render(cast.newcomers[2] ?? ""));

    expect(view.position).toBe(3);
    expect(view.text).toBe(rankText(3, 12));
    expect(view.board).toEqual(TOP_NEW.map((row, index) => [...row, index === 2]));
  });

  it("quien quedó fuera del top 10 conserva su puesto y no aparece en la lista", async () => {
    const cast = await seedBoards();

    const view = shown(await render(cast.newcomers[11] ?? "", { tablero: "nuevos" }));

    expect(view.position).toBe(12);
    expect(view.text).toBe(rankText(12, 12));
    expect(view.board).toEqual(TOP_NEW.map((row) => [...row, false]));
  });

  it("una veterana en el tablero de nuevos ve su puesto entre veteranos y el top 10 de nuevos", async () => {
    const cast = await seedBoards();

    const view = shown(await render(cast.veterans[1] ?? ""));

    expect(view.position).toBe(2);
    expect(view.text).toBe(rankText(2, 2));
    expect(view.board).toEqual(TOP_NEW.map((row) => [...row, false]));
  });

  it("una veterana en su tablero ve solo a quienes suman puntos, con su fila marcada", async () => {
    const cast = await seedBoards();

    const view = shown(await render(cast.veterans[0] ?? "", { tablero: "veteranos" }));

    expect(view.position).toBe(1);
    expect(view.board).toEqual([
      [1, "Veterana A", "80", true],
      [2, "Veterana B", "20", false],
    ]);
  });

  it("quien no suma puntos no tiene puesto y ve el tablero de los demás", async () => {
    const cast = await seedBoards();

    const view = shown(await render(cast.withoutPoints));

    expect(view.position).toBe("");
    expect(view.text).toBe(t("T-541"));
    expect(view.board).toEqual(TOP_NEW.map((row) => [...row, false]));
  });

  it("en el tablero de comités el puesto propio sigue saliendo", async () => {
    const cast = await seedBoards();

    const view = shown(await render(cast.newcomers[0] ?? "", { tablero: "comites" }));

    expect(view.position).toBe(1);
    expect(view.board).toEqual([]);
  });

  it("el diálogo recibe los logros vivos sin ver, del más viejo al más nuevo y con su booster", async () => {
    const cast = await seedBoards();
    await enableGamification();
    const expected = await seedUnseen(
      cast.newcomers[0] ?? "",
      cast.newcomers[1] ?? "",
      cast.termId,
    );

    expect(shown(await render(cast.newcomers[0] ?? "")).unseen).toEqual(expected);
    expect(shown(await render(cast.withoutPoints)).unseen).toEqual([]);
  });

  it("con la gamificación apagada el diálogo no recibe nada", async () => {
    const cast = await seedBoards();
    await seedUnseen(cast.newcomers[0] ?? "", cast.newcomers[1] ?? "", cast.termId);

    expect(shown(await render(cast.newcomers[0] ?? "")).unseen).toEqual([]);
  });
});

const activeMemberReads = (queries: CountedQuery[]) =>
  reads(queries, 'from "membership" inner join "person"');
const reads = (queries: CountedQuery[], fragment: string) =>
  queries.filter((query) => query.text.includes(fragment)).length;
const boardTotals = (queries: CountedQuery[]) =>
  queries.filter(
    (query) => query.text.includes('from "point_entry"') && query.text.includes("group by"),
  ).length;

describe("GH Points: cuánto lee la vista (DT-224)", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("con el tablero propio lee a los activos una vez y suma el tablero una vez", async () => {
    const cast = await seedBoards();

    const { result, queries } = await countQueries(() => render(cast.newcomers[2] ?? ""));

    expect(shown(result).position).toBe(3);
    expect(shown(result).board).toHaveLength(10);
    expect(activeMemberReads(queries)).toBe(1);
    expect(boardTotals(queries)).toBe(1);
  });

  it("con el tablero ajeno lee a los activos una vez y suma cada tablero una vez", async () => {
    const cast = await seedBoards();

    const { result, queries } = await countQueries(() => render(cast.veterans[1] ?? ""));

    expect(shown(result).position).toBe(2);
    expect(shown(result).board).toHaveLength(10);
    expect(activeMemberReads(queries)).toBe(1);
    expect(boardTotals(queries)).toBe(2);
  });

  it("para el diálogo de insignias trae solo los logros sin ver, no la colección ni la historia que la sostiene", async () => {
    const cast = await seedBoards();
    await enableGamification();
    const expected = await seedUnseen(
      cast.newcomers[0] ?? "",
      cast.newcomers[1] ?? "",
      cast.termId,
    );

    const { result, queries } = await countQueries(() => render(cast.newcomers[0] ?? ""));

    expect(shown(result).unseen).toEqual(expected);
    const achievementReads = queries.filter((query) => query.text.includes('from "achievement"'));
    expect(achievementReads.map((query) => query.rows)).toEqual([expected.length]);
    expect(reads(queries, 'from "wordle_game"')).toBe(0);
    expect(reads(queries, 'from "challenge_participation"')).toBe(0);
  });
  it("cada vista lee de nuevo: un ajuste entre una y otra cambia el puesto", async () => {
    const cast = await seedBoards();
    const personId = cast.newcomers[2] ?? "";
    expect(shown(await render(personId)).position).toBe(3);

    await adjustPointsAs(
      { personId: cast.veterans[0] ?? "", ip: null },
      { personId, termId: cast.termId, points: 100, reason: "bono de prueba" },
    );

    expect(shown(await render(personId)).position).toBe(1);
  });
});

describe("insignias sin ver: la lectura directa (DT-224)", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("devuelve lo mismo que la colección: vivos, no históricos, sin ver y de insignia activa", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("sinver1@test.dev");
    const otherId = await seedMember("sinver2@test.dev");
    const expected = await seedUnseen(personId, otherId, termId);

    const unseen = await unseenBadgesFor(personId);

    expect(unseen.map((item) => [item.achievement.id, item.boosterKind])).toEqual(
      expected.map((item) => [item.achievementId, item.boosterKind]),
    );
    expect(unseen).toEqual((await collectionFor(personId)).unseen);
    expect(await unseenBadgesFor(otherId)).toEqual((await collectionFor(otherId)).unseen);
  });

  it("cuesta dos consultas, y una sola cuando no hay nada sin ver", async () => {
    const termId = await seedTerm();
    const personId = await seedMember("sinver3@test.dev");
    const otherId = await seedMember("sinver4@test.dev");
    const nobody = await seedMember("sinver5@test.dev");
    await seedUnseen(personId, otherId, termId);

    const some = await countQueries(() => unseenBadgesFor(personId));
    const none = await countQueries(() => unseenBadgesFor(nobody));

    expect(some.result).toHaveLength(2);
    expect(some.queries).toHaveLength(2);
    expect(none.result).toEqual([]);
    expect(none.queries).toHaveLength(1);
  });
});
