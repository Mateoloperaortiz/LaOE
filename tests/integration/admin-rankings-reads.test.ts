import { eq } from "drizzle-orm";
import { isValidElement, type ReactNode } from "react";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { adjustPointsAs } from "@/modules/participation";
import { rankingsResource } from "@/modules/participation/admin";
import { listActiveMemberRefs } from "@/modules/people";
import { person } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { currentTermCode, seedMember, seedTerm, seedVeteran } from "../factories";
import { adminActor } from "../factories/actor";
import { countQueries } from "../helpers/queries";
import { elements } from "../helpers/react-tree";
import { session } from "../helpers/session";
import { truncateAll } from "./db";

// Los rankings del término para GH (ADR-008, ADR-024): la pantalla del admin con los tableros de
// nuevos, veteranos y comités, y el exporte de los tableros de personas. Lo que muestran y lo que
// traen se fija primero, y después cuánto leen para armarlo.

let adminId = "";

const { default: RankingsPage } = await import("@/app/admin/rankings/page");

function render(search: Record<string, string>) {
  return RankingsPage({ params: Promise.resolve({}), searchParams: Promise.resolve(search) });
}

/** El texto de una celda; de un numeral de marca, su valor. */
function text(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (Array.isArray(node)) {
    return node.map(text).join("");
  }
  if (isValidElement<Record<string, unknown>>(node)) {
    return "value" in node.props
      ? String(node.props.value)
      : text(node.props.children as ReactNode);
  }
  return String(node);
}

/** Cada tablero de la pantalla por su título: las celdas de cada fila y, tras el nombre, su enlace. */
function shown(tree: Awaited<ReturnType<typeof render>>) {
  const sections = elements(tree).filter((item) => item.type === "section");
  return Object.fromEntries(
    sections.map((section) => {
      const body = elements(section).find((item) => item.type === "tbody");
      const rows = body ? elements(body).filter((item) => item.type === "tr") : [];
      return [
        String(section.props["aria-label"]),
        rows.map((row) => {
          const cells = elements(row).filter((item) => item.type === "td");
          const link = elements(row).find((item) => "href" in item.props);
          const [rank, name, ...rest] = cells.map((cell) => text(cell.props.children as ReactNode));
          return [rank, name, link?.props.href ?? null, ...rest];
        }),
      ];
    }),
  );
}

interface Cast {
  termId: string;
  newcomers: [string, string, string];
  veteran: string;
}

/**
 * Tres nuevas (dos empatadas con puntos y una sin puntos) y tres veteranos: una con puntos, una con
 * puntos y los datos ya anonimizados, y el admin sin puntos.
 */
async function seedBoards(): Promise<Cast> {
  const termId = await seedTerm(currentTermCode());
  adminId = await seedVeteran("admin@test.dev", { firstName: "Admin", lastName: "Veterano" });
  session.actor = adminActor(adminId);
  const give = (personId: string, points: number) =>
    adjustPointsAs(
      { personId: adminId, ip: null },
      { personId, termId, points, reason: "bono de prueba" },
    );
  const newcomerA = await seedMember("nueva.a@test.dev", { firstName: "Nueva", lastName: "A" });
  const newcomerB = await seedMember("nueva.b@test.dev", { firstName: "Nueva", lastName: "B" });
  const newcomerC = await seedMember("nueva.c@test.dev", { firstName: "Nueva", lastName: "C" });
  const veteran = await seedVeteran("veterana.a@test.dev", {
    firstName: "Veterana",
    lastName: "A",
  });
  const anonymous = await seedVeteran("veterana.b@test.dev", {
    firstName: "Veterana",
    lastName: "B",
  });
  await give(newcomerA, 40);
  await give(newcomerB, 40);
  await give(veteran, 80);
  await give(anonymous, 20);
  await getDb().update(person).set({ anonymizedAt: new Date() }).where(eq(person.id, anonymous));
  return { termId, newcomers: [newcomerA, newcomerB, newcomerC], veteran };
}

const [newcomersTab = "", veteransTab = "", committeesTab = ""] = tList("T-083");
const VETERAN_TERM = "2025-1";

describe("rankings del admin: lo que muestra la pantalla y lo que trae el exporte", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("la pantalla muestra el tablero de nuevos y el de veteranos completos: puesto, nombre con su enlace, semestre de ingreso y puntos", async () => {
    const { termId, newcomers, veteran } = await seedBoards();
    const code = currentTermCode();

    const boards = shown(await render({ termId }));

    expect(boards).toEqual({
      [newcomersTab]: [
        ["1", "Nueva A", `/admin/personas/${newcomers[0]}`, code, "40"],
        ["1", "Nueva B", `/admin/personas/${newcomers[1]}`, code, "40"],
        ["3", "Nueva C", `/admin/personas/${newcomers[2]}`, code, "0"],
      ],
      [veteransTab]: [
        ["1", "Veterana A", `/admin/personas/${veteran}`, VETERAN_TERM, "80"],
        ["2", t("T-223"), null, VETERAN_TERM, "20"],
        ["3", "Admin Veterano", `/admin/personas/${adminId}`, VETERAN_TERM, "0"],
      ],
      [committeesTab]: [],
    });
  });

  it("el exporte trae los dos tableros, nuevos primero, con puesto, tablero, nombre, semestre de ingreso y puntos", async () => {
    const { termId } = await seedBoards();
    const code = currentTermCode();

    const listed = await rankingsResource.list({
      q: "",
      page: 1,
      pageSize: 100,
      filters: { termId },
    });

    expect(listed.total).toBe(6);
    expect(listed.rows.map((row) => rankingsResource.exportRow(row))).toEqual([
      {
        puesto: 1,
        tablero: newcomersTab,
        nombre: "Nueva A",
        semestre_de_ingreso: code,
        puntos: 40,
      },
      {
        puesto: 1,
        tablero: newcomersTab,
        nombre: "Nueva B",
        semestre_de_ingreso: code,
        puntos: 40,
      },
      { puesto: 3, tablero: newcomersTab, nombre: "Nueva C", semestre_de_ingreso: code, puntos: 0 },
      {
        puesto: 1,
        tablero: veteransTab,
        nombre: "Veterana A",
        semestre_de_ingreso: VETERAN_TERM,
        puntos: 80,
      },
      {
        puesto: 2,
        tablero: veteransTab,
        nombre: t("T-223"),
        semestre_de_ingreso: VETERAN_TERM,
        puntos: 20,
      },
      {
        puesto: 3,
        tablero: veteransTab,
        nombre: "Admin Veterano",
        semestre_de_ingreso: VETERAN_TERM,
        puntos: 0,
      },
    ]);
  });

  it("el exporte filtrado por tablero trae solo ese tablero", async () => {
    const { termId } = await seedBoards();
    const params = { q: "", page: 1, pageSize: 100 };

    const newcomers = await rankingsResource.list({ ...params, filters: { termId, board: "NEW" } });
    const veterans = await rankingsResource.list({
      ...params,
      filters: { termId, board: "VETERAN" },
    });

    expect(newcomers.rows.map((row) => [row.board, row.rank, row.name])).toEqual([
      ["NEW", 1, "Nueva A"],
      ["NEW", 1, "Nueva B"],
      ["NEW", 3, "Nueva C"],
    ]);
    expect(veterans.rows.map((row) => [row.board, row.rank, row.name])).toEqual([
      ["VETERAN", 1, "Veterana A"],
      ["VETERAN", 2, t("T-223")],
      ["VETERAN", 3, "Admin Veterano"],
    ]);
  });
});

describe("rankings del admin: cuánto leen para armar los dos tableros (DT-309)", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  /** El SQL con que la casa lee a los activos, tomado de la lectura misma y no de una copia del texto. */
  async function activeMembersRead(): Promise<string> {
    const { queries } = await countQueries(() => listActiveMemberRefs());
    expect(queries).toHaveLength(1);
    return queries[0]?.text ?? "";
  }

  it("la pantalla lee a los activos una sola vez para los dos tableros", async () => {
    const { termId } = await seedBoards();
    const activeRead = await activeMembersRead();

    const { result, queries } = await countQueries(() => render({ termId }));

    expect(Object.values(shown(result)).map((rows) => rows.length)).toEqual([3, 3, 0]);
    expect(queries.filter((query) => query.text === activeRead)).toHaveLength(1);
    // Eran 8: los términos, el vigente, los activos dos veces, los puntos de cada tablero y los comités.
    expect(queries.length).toBeLessThanOrEqual(7);
  });

  it("el exporte de los dos tableros lee a los activos una sola vez", async () => {
    const { termId } = await seedBoards();
    const activeRead = await activeMembersRead();

    const { result, queries } = await countQueries(() =>
      rankingsResource.list({ q: "", page: 1, pageSize: 100, filters: { termId } }),
    );

    expect(result.total).toBe(6);
    expect(queries.filter((query) => query.text === activeRead)).toHaveLength(1);
    // Eran 5: los términos, los activos dos veces y los puntos de cada tablero.
    expect(queries.length).toBeLessThanOrEqual(4);
  });
});
