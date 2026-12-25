import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { complianceResource } from "@/modules/permanence/admin";
import { resolveFilters } from "@/shared/admin-kit/types";
import { tList } from "@/shared/copy";
import { truncateAll } from "./db";

// Compara con posiciones literales de T-789 y no con el orden que lee el código, como la tabla de
// enum-label-pairs (ADR-126).

describe("los filtros del recurso de cumplimiento", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("ofrece cada filtro, en su orden, con la pieza de T-789 de su posición", async () => {
    const list: readonly string[] = tList("T-789");
    const positions = {
      todos: 0,
      "por-debajo": 1,
      "no-alcanza": 2,
      prueba: 3,
      nuevos: 4,
      exentos: 5,
    };
    expect(new Set(list).size).toBe(6);

    // Por la entrada del kit, que es por donde la leen la barra de filtros y la ruta del exporte.
    const filters = await resolveFilters(complianceResource);
    const compliance = filters.find((filter) => filter.key === "filtro");

    expect(compliance?.label).toBe(list[0]);
    expect(compliance?.options).toEqual(
      Object.entries(positions).map(([value, position]) => ({ value, label: list[position] })),
    );
  });
});
