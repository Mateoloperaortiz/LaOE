import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { closeBudgetAs, createBudgetAs } from "@/modules/finance/domain/commands";
import { tList } from "@/shared/copy";
import { seedCommittee, seedMember } from "../factories";
import { adminActor } from "../factories/actor";
import { seedOpenBudget } from "../factories/open-budget";
import { requestExport } from "../helpers/admin-export";
import { session } from "../helpers/current-actor";
import { truncateAll } from "./db";

// El CSV de presupuestos sale de la casa con el tipo y el estado de cada presupuesto escritos con
// su etiqueta (T-2286 y T-2202), y no con el código (ADR-126).

vi.mock("@/modules/identity/current", () => import("../helpers/current-actor"));

/** Las filas del CSV, sin el BOM ni la cabecera, como un objeto por fila con las columnas del archivo. */
async function exportedBudgets(): Promise<Record<string, string>[]> {
  const response = await requestExport("presupuestos");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  const [header = "", ...lines] = (await response.text()).replace(/^﻿/, "").trimEnd().split("\r\n");
  const columns = header.split(",");
  return lines.map((line) => {
    const cells = line.split(",");
    return Object.fromEntries(columns.map((column, index) => [column, cells[index] ?? ""]));
  });
}

describe("el CSV de presupuestos", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("lleva en cada fila la etiqueta de su tipo y la de su estado, y no el código", async () => {
    const adminId = await seedMember("admin.presupuestos@eafit.edu.co");
    session.actor = adminActor(adminId);
    const [draftCommittee, openCommittee, closedCommittee] = await Promise.all([
      seedCommittee("borrador", "Comité Borrador"),
      seedCommittee("abierto", "Comité Abierto"),
      seedCommittee("cerrado", "Comité Cerrado"),
    ]);
    // Uno por estado: en borrador, abierto con sus dos aprobaciones y cerrado. El cerrado es además
    // el extraordinario, para que las dos piezas de los tipos salgan en el archivo.
    await createBudgetAs(SYSTEM_ACTOR, { committeeId: draftCommittee, year: 2026 });
    await seedOpenBudget(openCommittee);
    const closed = await createBudgetAs(SYSTEM_ACTOR, {
      committeeId: closedCommittee,
      year: 2026,
      kind: "EXTRAORDINARY",
      title: "Semana de la carrera",
    });
    await closeBudgetAs(SYSTEM_ACTOR, closed.id);

    const rows = await exportedBudgets();

    const kinds = tList("T-2286");
    const statuses = tList("T-2202");
    const byCommittee = Object.fromEntries(
      rows.map((row) => [row.comité, { tipo: row.tipo, estado: row.estado }]),
    );
    expect(byCommittee).toEqual({
      "Comité Borrador": { tipo: kinds[0], estado: statuses[0] },
      "Comité Abierto": { tipo: kinds[0], estado: statuses[1] },
      "Comité Cerrado": { tipo: kinds[1], estado: statuses[2] },
    });
    // Tres piezas distintas de cada lista y ningún código del modelo en el archivo.
    expect(new Set([kinds[0], kinds[1]]).size).toBe(2);
    expect(new Set([statuses[0], statuses[1], statuses[2]]).size).toBe(3);
    const cells = rows.flatMap((row) => [row.tipo, row.estado]);
    for (const code of ["ORDINARY", "EXTRAORDINARY", "DRAFT", "OPEN", "CLOSED"]) {
      expect(cells).not.toContain(code);
    }
  });
});
