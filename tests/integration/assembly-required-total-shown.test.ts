import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { adjustRequirementAs } from "@/modules/participation";
import { AdminFact } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy";
import { seedCheckIn, seedMember, seedOccasion, seedTerm } from "../factories";
import { adminActor, memberActor } from "../factories/actor";
import { elements } from "../helpers/react-tree";
import { session } from "../helpers/session";
import { truncateAll } from "./db";

// Las asambleas obligatorias que leen el miembro en GH Points (T-545) y GH en el Resumen de la
// Persona 360 (T-670): de cuántas, las ordinarias que exige el requisito más la elección de junta y
// la segunda vuelta cuando aplican; y cuántas lleva firmadas (ADR-128). Las dos pantallas dicen lo
// mismo. Se montan enteras contra Postgres; solo se reemplaza quién tiene la sesión.

const { default: GhPointsPage } = await import("@/app/app/gh-points/page");
const { default: PersonaPage } = await import("@/app/admin/personas/[id]/page");
const { SummaryTab } = await import("@/app/admin/personas/[id]/_ui/SummaryTab");

let adminId = "";

/** La línea de asambleas obligatorias que GH Points le muestra al miembro. */
async function memberReads(personId: string): Promise<unknown> {
  session.actor = memberActor(personId);
  const tree = await GhPointsPage({
    params: Promise.resolve({}),
    searchParams: Promise.resolve({}),
  });
  const section = elements(tree).find((item) => item.props["aria-labelledby"] === "asambleas");
  if (!section) {
    throw new Error("GH Points no montó la sección de asambleas");
  }
  const line = elements(section).find((item) => item.type === "p");
  return line?.props.children;
}

/** Lo que el Resumen de la Persona 360 pinta en «Asambleas». */
async function ghReads(personId: string): Promise<unknown> {
  session.actor = adminActor(adminId);
  const tree = await PersonaPage({
    params: Promise.resolve({ id: personId }),
    searchParams: Promise.resolve({}),
  });
  const tab = elements(tree).find((item) => item.type === SummaryTab);
  if (!tab) {
    throw new Error("la Persona 360 no montó el Resumen");
  }
  const summary = await SummaryTab(tab.props as Parameters<typeof SummaryTab>[0]);
  const label = tList("T-453")[5];
  const fact = elements(summary).find(
    (item) => item.type === AdminFact && item.props.label === label,
  );
  return fact?.props.value;
}

/** Las dos pantallas dicen lo mismo: cuántas obligatorias firmó y de cuántas. */
async function expectBoth(personId: string, n: number, total: number): Promise<void> {
  expect(await memberReads(personId)).toBe(t("T-545", { n, total }));
  expect(await ghReads(personId)).toBe(t("T-670", { n, total }));
}

describe("las asambleas obligatorias que muestran GH Points y la Persona 360: cuántas lleva firmadas y de cuántas", () => {
  let termId = "";
  let personId = "";

  beforeEach(async () => {
    await truncateAll();
    termId = await seedTerm();
    adminId = await seedMember("admin.asambleas@test.dev");
    personId = await seedMember("miembro.asambleas@test.dev");
  });
  afterAll(closeDb);

  /** Una asamblea citada en el semestre; una asamblea no da puntos. */
  const seedAssembly = (assemblyKind: "ORDINARY" | "BOARD_ELECTION" | "RUNOFF") =>
    seedOccasion(termId, { kind: "ASSEMBLY", assemblyKind, points: 0 });

  /** GH le ajusta el requisito a la persona, con motivo (ADR-024). */
  const adjust = (
    requiredOrdinary: number,
    requiresBoardElection: boolean,
    requiresRunoff: boolean,
  ) =>
    adjustRequirementAs(
      { personId: adminId, ip: null },
      {
        termId,
        personId,
        requiredOrdinary,
        requiresBoardElection,
        requiresRunoff,
        reason: "Ajuste sintético",
      },
    );

  it("sin elección de junta ni segunda vuelta citadas, el total es el de las ordinarias del semestre", async () => {
    await expectBoth(personId, 0, 1);
  });

  it("la elección de junta y la segunda vuelta citadas suman una cada una, y la firmada cuenta en lo que lleva", async () => {
    const election = await seedAssembly("BOARD_ELECTION");
    await expectBoth(personId, 0, 2);

    await seedAssembly("RUNOFF");
    await expectBoth(personId, 0, 3);

    await seedCheckIn(election.id, personId);
    await expectBoth(personId, 1, 3);
  });

  it("con el requisito ajustado a la persona, el total sale del ajuste: sus ordinarias y solo lo que el ajuste exige", async () => {
    await seedAssembly("BOARD_ELECTION");
    await seedAssembly("RUNOFF");
    await adjust(4, false, false);
    await expectBoth(personId, 0, 4);
    await adjust(4, true, false);
    await expectBoth(personId, 0, 5);
    await adjust(4, false, true);
    await expectBoth(personId, 0, 5);
    await adjust(4, true, true);
    await expectBoth(personId, 0, 6);
  });

  it("cada vuelta adicional cuenta en el total y firmar una no oculta las que faltan", async () => {
    const first = await seedAssembly("RUNOFF");
    await seedAssembly("RUNOFF");
    const third = await seedAssembly("RUNOFF");
    await seedCheckIn(first.id, personId);
    await expectBoth(personId, 1, 4);
    await seedCheckIn(third.id, personId, "EXCUSED");
    await expectBoth(personId, 1, 4);
    await adjust(0, false, true);
    await expectBoth(personId, 1, 3);
    await adjust(0, false, false);
    await expectBoth(personId, 0, 0);
  });

  it("las ordinarias firmadas cuentan hasta las que exige el requisito: una firmada de más no suma", async () => {
    const first = await seedAssembly("ORDINARY");
    const second = await seedAssembly("ORDINARY");
    const third = await seedAssembly("ORDINARY");
    await seedCheckIn(first.id, personId);
    await expectBoth(personId, 1, 1);

    // El semestre exige una: con las tres firmadas sigue llevando una de una.
    for (const assembly of [second, third]) {
      await seedCheckIn(assembly.id, personId);
    }
    await expectBoth(personId, 1, 1);

    // El tope es el del requisito de la persona: sube con el ajuste, y por debajo del tope cuentan
    // todas las firmadas.
    await adjust(2, false, false);
    await expectBoth(personId, 2, 2);
    await adjust(4, false, false);
    await expectBoth(personId, 3, 4);
  });

  it("la segunda vuelta firmada cuenta en lo que lleva, y con la elección de junta firmada son dos", async () => {
    const election = await seedAssembly("BOARD_ELECTION");
    const runoff = await seedAssembly("RUNOFF");

    await seedCheckIn(runoff.id, personId);
    await expectBoth(personId, 1, 3);

    await seedCheckIn(election.id, personId);
    await expectBoth(personId, 2, 3);
  });

  it("la asamblea firmada que el requisito ajustado no exige no cuenta en lo que lleva", async () => {
    const election = await seedAssembly("BOARD_ELECTION");
    const runoff = await seedAssembly("RUNOFF");
    await seedCheckIn(election.id, personId);
    await seedCheckIn(runoff.id, personId);
    await adjust(4, false, false);
    await expectBoth(personId, 0, 4);
    await adjust(4, true, false);
    await expectBoth(personId, 1, 5);
    await adjust(4, false, true);
    await expectBoth(personId, 1, 5);
    await adjust(4, true, true);
    await expectBoth(personId, 2, 6);
  });
});
