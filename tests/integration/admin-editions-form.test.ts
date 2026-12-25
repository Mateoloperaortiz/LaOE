import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getResource } from "@/app/admin/_kit/registry";
import { closeDb } from "@/db/client";
import { t } from "@/shared/copy";
import { seedCommittee } from "../factories";
import { truncateAll } from "./db";

// El formulario tal como lo arma el registro del admin: `events` no importa `people` (ADR-110) y
// las opciones de comité las pone el registro.

describe("formulario de ediciones del admin", () => {
  beforeEach(() => truncateAll());
  afterAll(() => closeDb());

  it("ofrece como organizadores los comités vivos, y no los desactivados", async () => {
    const a3 = await seedCommittee("a3", "A3");
    const agro = await seedCommittee("agro", "AGRO");
    await seedCommittee("viejo", "VIEJO", { status: "INACTIVE" });

    const resource = getResource("ediciones");
    const fields =
      typeof resource?.fields === "function" ? await resource.fields() : (resource?.fields ?? []);

    const organizers = fields.find((field) => field.name === "committeeIds");
    expect(organizers).toMatchObject({ label: t("T-354"), type: "multiselect" });
    expect(organizers?.options).toEqual([
      { value: a3, label: "A3" },
      { value: agro, label: "AGRO" },
    ]);
  });
});
