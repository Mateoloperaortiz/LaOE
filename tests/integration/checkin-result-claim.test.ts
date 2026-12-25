import { eq } from "drizzle-orm";
import type { ReactNode } from "react";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { checkIn, occasion } from "@/modules/participation/schema";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { seedCheckIn, seedMember, seedOccasion, seedTerm } from "../factories";
import { memberActor } from "../factories/actor";
import { elements } from "../helpers/react-tree";
import { session } from "../helpers/session";
import { db, truncateAll } from "./db";

// El `r` de la dirección de `/a/[publicId]` es el resultado con que la action redirige, pero
// cualquiera con sesión lo puede escribir a mano: el que anuncia un registro vale solo si la
// asistencia guardada lo respalda (ADR-120). Si no, no pinta nada y la pantalla sale según lo
// guardado.

const { default: CheckInPage } = await import("@/app/a/[publicId]/page");

const POINTS = 5;
const FORM = { mark: "(formulario)", text: "", seal: false };

type Existing = "APPROVED" | "PENDING" | "REJECTED" | null;

async function shown(publicId: string, result: string) {
  const tree: ReactNode = await CheckInPage({
    params: Promise.resolve({ publicId }),
    searchParams: Promise.resolve({ r: result }),
  });
  const all = elements(tree);
  const message = all.find((item) => item.props["data-resultado"] !== undefined);
  if (!message) {
    return all.some((item) => item.type === ActionForm)
      ? FORM
      : { mark: "(nada)", text: "", seal: false };
  }
  return {
    mark: message.props["data-resultado"],
    text: message.props.children,
    // El sello llega solo o dentro del momento de marca (ADR-160), que lo envuelve.
    seal: all.some(
      (item) =>
        typeof item.type === "function" && ["SelloOE", "SuccessMoment"].includes(item.type.name),
    ),
  };
}

async function seedClaim(existing: Existing): Promise<string> {
  const termId = await seedTerm();
  const personId = await seedMember("quien.registra@eafit.edu.co");
  const seeded = await seedOccasion(termId, { status: "OPEN", points: POINTS });
  const [row] = await db().select().from(occasion).where(eq(occasion.id, seeded.id));
  if (!row) throw new Error("sin ocasión");
  expect(row.points).toBe(POINTS);
  if (existing) {
    await seedCheckIn(row.id, personId, existing, { source: "SELF_QR" });
  }
  session.actor = memberActor(personId);
  return row.publicId;
}

const withPoints = () => t("T-092", { n: POINTS }).replace(/\s*¡OE OE OE!$/, "");

beforeEach(truncateAll);
afterAll(closeDb);

describe("el resultado que trae la dirección de un check-in", () => {
  it.each([
    { status: "APPROVED", attendanceExtent: "PARTIAL", attendanceList: "FIRST" },
    { status: "EXCUSED", attendanceExtent: "PARTIAL", attendanceList: "SECOND" },
    { status: "EXCUSED", attendanceExtent: null, attendanceList: null },
  ] as const)("$status/$attendanceExtent no anuncia asistencia completa en la información de puntos", async ({
    status,
    attendanceExtent,
    attendanceList,
  }) => {
    const termId = await seedTerm();
    const personId = await seedMember("parcial.pantalla@eafit.edu.co");
    const assembly = await seedOccasion(termId, {
      kind: "ASSEMBLY",
      assemblyKind: "ORDINARY",
      points: 0,
      status: "CLOSED",
    });
    const checkInId = await seedCheckIn(assembly.id, personId);
    await db()
      .update(checkIn)
      .set({ status, attendanceExtent, attendanceList })
      .where(eq(checkIn.id, checkInId));
    session.actor = memberActor(personId);
    const tree = await CheckInPage({
      params: Promise.resolve({ publicId: assembly.publicId }),
      searchParams: Promise.resolve({ r: "registrado" }),
    });
    const values = elements(tree)
      .filter((item) => item.type === "dd")
      .map((item) => item.props.children);
    expect(values).not.toContain(t("T-530"));
    expect(values).toContain("Sin puntos");
  });

  it.each<[result: string, existing: Existing, mark: string, text: () => string, seal: boolean]>([
    // Con la fila que lo respalda, el resultado pinta su texto y su marca.
    ["puntos", "APPROVED", "puntos", withPoints, true],
    ["registrado", "APPROVED", "registrado", () => t("T-093"), false],
    ["pendiente", "PENDING", "pendiente", () => t("T-094"), false],
    // Con una asistencia en otro estado no pinta nada: decide la fila, y la marca es la del estado.
    ["puntos", "PENDING", "estado", () => t("T-094"), false],
    ["registrado", "PENDING", "estado", () => t("T-094"), false],
    ["pendiente", "APPROVED", "estado", () => t("T-095"), false],
    ["puntos", "REJECTED", "estado", () => t("T-532"), false],
    ["registrado", "REJECTED", "estado", () => t("T-532"), false],
    ["pendiente", "REJECTED", "estado", () => t("T-532"), false],
    // Un resultado que no anuncia un registro conserva su marca y deja decidir a la fila.
    ["repetido", "APPROVED", "repetido", () => t("T-095"), false],
  ])("«%s» con una asistencia %s sale con la marca «%s»", async (result, existing, mark, text, seal) => {
    const publicId = await seedClaim(existing);
    expect(await shown(publicId, result)).toEqual({ mark, text: text(), seal });
  });

  it.each([
    "puntos",
    "registrado",
    "pendiente",
  ])("«%s» sin asistencia no anuncia nada: sale el formulario de registro", async (result) => {
    const publicId = await seedClaim(null);
    expect(await shown(publicId, result)).toEqual(FORM);
  });

  it("el texto de los puntos no repite el grito que ya trae el sello", () => {
    expect(withPoints()).not.toContain("¡OE OE OE!");
    expect(withPoints()).toContain(String(POINTS));
  });
});
