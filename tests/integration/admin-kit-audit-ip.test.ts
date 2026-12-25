import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rowActionAction, saveResourceAction } from "@/app/admin/_kit/actions";
import { closeDb, getDb } from "@/db/client";
import { permission } from "@/modules/identity/schema";
import { tag } from "@/modules/people/schema";
import { seedMember } from "../factories";
import { IP } from "../helpers/admin-session";
import { signInAdmin } from "../helpers/admin-sign-in";
import { EMPTY_FORM, kitForm, settle } from "../helpers/next";
import { auditActors } from "../helpers/records";
import { truncateAll } from "./db";

// Lo que se escribe por el admin kit se audita con la IP del request (ADR-082). Acá va el
// camino entero, con el registro y la base de verdad. Conceder y revocar permisos es lo más sensible
// que hace el kit; un permiso no se edita, así que editar va con una etiqueta.

vi.mock("next/headers", () => import("../helpers/admin-session"));
vi.mock("@/modules/identity/current", () => import("../helpers/current-actor"));

const ADMIN = "admin.kit@eafit.edu.co";
const TARGET = "destino.kit@eafit.edu.co";

describe("auditoría de lo que se escribe por el admin kit", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("conceder un permiso por el kit deja en la auditoría la IP de quien lo concedió", async () => {
    const adminId = await signInAdmin(ADMIN);
    await seedMember(TARGET);

    const saved = saveResourceAction(
      EMPTY_FORM,
      kitForm("permisos", { email: TARGET, code: "BOARD" }),
    );

    expect(await settle(saved)).toBe("redirect:/admin/permisos?guardado=1");
    expect(await auditActors("permission.granted")).toEqual([{ actorId: adminId, ip: IP }]);
  });

  it("editar por el kit deja en la auditoría la IP de quien editó", async () => {
    const adminId = await signInAdmin(ADMIN);
    await settle(saveResourceAction(EMPTY_FORM, kitForm("etiquetas", { name: "Egresados" })));
    const [created] = await getDb().select({ id: tag.id }).from(tag);
    if (!created) throw new Error("la etiqueta no se creó");

    const saved = saveResourceAction(
      EMPTY_FORM,
      kitForm("etiquetas", { __id: created.id, name: "Egresadas" }),
    );

    expect(await settle(saved)).toBe("redirect:/admin/etiquetas?guardado=1");
    expect(await auditActors("tag.updated")).toEqual([{ actorId: adminId, ip: IP }]);
  });

  it("revocar un permiso desde la fila deja en la auditoría la IP de quien lo revocó", async () => {
    const adminId = await signInAdmin(ADMIN);
    await seedMember(TARGET);
    await settle(
      saveResourceAction(EMPTY_FORM, kitForm("permisos", { email: TARGET, code: "BOARD" })),
    );
    const [granted] = await getDb().select({ id: permission.id }).from(permission);
    if (!granted) throw new Error("el permiso no se concedió");

    const revoked = rowActionAction(kitForm("permisos", { __action: "revoke", __id: granted.id }));

    expect(await settle(revoked)).toBe("redirect:/admin/permisos");
    expect(await auditActors("permission.revoked")).toEqual([{ actorId: adminId, ip: IP }]);
  });
});
