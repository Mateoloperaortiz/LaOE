import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rowActionAction, saveResourceAction } from "@/app/admin/_kit/actions";
import { closeDb, getDb } from "@/db/client";
import { permission } from "@/modules/identity/schema";
import { tag } from "@/modules/people/schema";
import type { FormState } from "@/shared/admin-kit/types";
import { seedMember } from "../factories";
import { adminActor } from "../factories/actor";
import { IP } from "../helpers/admin-session";
import { session } from "../helpers/current-actor";
import { formData, settle } from "../helpers/next";
import { auditActors } from "../helpers/records";
import { truncateAll } from "./db";

// Lo que se escribe por el admin kit se audita con la IP del request (ADR-082; ADR-116 regla
// 10). Acá va el camino entero, con el registro y la base de verdad: la action del kit, el recurso de
// permisos y la fila de `audit_log`. Conceder y revocar permisos es lo más sensible que hace el kit;
// un permiso no se edita, así que editar va con una etiqueta.

vi.mock("next/headers", () => import("../helpers/admin-session"));
vi.mock("@/modules/identity/current", () => import("../helpers/current-actor"));

const initial: FormState = { ok: false, message: null, errors: {}, values: {} };
const TARGET = "destino.kit@eafit.edu.co";

function kitForm(values: Record<string, string>, resource = "permisos"): FormData {
  return formData({ __resource: resource, __returnTo: `/admin/${resource}`, ...values });
}

async function seedAdminSession(): Promise<string> {
  const adminId = await seedMember("admin.kit@eafit.edu.co");
  await seedMember(TARGET);
  session.actor = adminActor(adminId);
  return adminId;
}

describe("auditoría de lo que se escribe por el admin kit", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("conceder un permiso por el kit deja en la auditoría la IP de quien lo concedió", async () => {
    const adminId = await seedAdminSession();

    const saved = saveResourceAction(initial, kitForm({ email: TARGET, code: "BOARD" }));

    expect(await settle(saved)).toBe("redirect:/admin/permisos?guardado=1");
    expect(await auditActors("permission.granted")).toEqual([{ actorId: adminId, ip: IP }]);
  });

  it("editar por el kit deja en la auditoría la IP de quien editó", async () => {
    const adminId = await seedAdminSession();
    await settle(saveResourceAction(initial, kitForm({ name: "Egresados" }, "etiquetas")));
    const [created] = await getDb().select({ id: tag.id }).from(tag);
    if (!created) throw new Error("la etiqueta no se creó");

    const saved = saveResourceAction(
      initial,
      kitForm({ __id: created.id, name: "Egresadas" }, "etiquetas"),
    );

    expect(await settle(saved)).toBe("redirect:/admin/etiquetas?guardado=1");
    expect(await auditActors("tag.updated")).toEqual([{ actorId: adminId, ip: IP }]);
  });

  it("revocar un permiso desde la fila deja en la auditoría la IP de quien lo revocó", async () => {
    const adminId = await seedAdminSession();
    await settle(saveResourceAction(initial, kitForm({ email: TARGET, code: "BOARD" })));
    const [granted] = await getDb().select({ id: permission.id }).from(permission);
    if (!granted) throw new Error("el permiso no se concedió");

    const revoked = rowActionAction(kitForm({ __action: "revoke", __id: granted.id }));

    expect(await settle(revoked)).toBe("redirect:/admin/permisos");
    expect(await auditActors("permission.revoked")).toEqual([{ actorId: adminId, ip: IP }]);
  });
});
