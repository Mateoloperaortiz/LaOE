import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { grantPermissionAs } from "@/modules/identity";
import { consumeAccessGrant } from "@/modules/identity/domain/access-grant";
import { findPasswordHash } from "@/modules/identity/domain/password";
import { verifyPassword } from "@/modules/identity/domain/pure";
import { accessGrant } from "@/modules/identity/schema";
import { BootstrapAccessError, bootstrapAccess } from "../../scripts/lib/bootstrap-access";
import { seedCredential, seedMembership, seedPerson, seedTerm } from "../factories";
import { auditRows, writtenRows } from "../helpers/records";
import { db, truncateAll } from "./db";

// Arranque del acceso (ADR-051): el único camino de vuelta cuando nadie puede entrar.

async function seedMember(
  email: string,
  status: "ACTIVE" | "INACTIVE" = "ACTIVE",
): Promise<string> {
  const termId = await seedTerm("2026-2", { startsOn: "2026-07-13", endsOn: "2026-12-05" });
  // Quien salió queda exalumno, como lo deja la baja.
  const personId = await seedPerson(email, {
    firstName: "Junta",
    ...(status === "INACTIVE" ? { stage: "ALUMNI" as const } : {}),
  });
  await seedMembership(personId, termId, status);
  return personId;
}

describe("bootstrapAccess", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("emite un enlace usable sin que nadie tenga sesión", async () => {
    const personId = await seedMember("arranque@eafit.edu.co");

    const result = await bootstrapAccess({ email: "Arranque@EAFIT.edu.co" });

    expect(result.personId).toBe(personId);
    expect(result.url).toContain("/activar/");
    const token = result.url.split("/activar/")[1] ?? "";
    const used = await consumeAccessGrant({
      token,
      password: "caracol de tinta 91",
      ip: null,
      userAgent: null,
    });
    expect(used.ok).toBe(true);
    expect(await findPasswordHash(personId)).not.toBeNull();
  });

  it("emite también para un ADMIN: es su camino de vuelta", async () => {
    const personId = await seedMember("arranque@eafit.edu.co");
    await grantPermissionAs(SYSTEM_ACTOR, { email: "arranque@eafit.edu.co", code: "ADMIN" });

    const result = await bootstrapAccess({ email: "arranque@eafit.edu.co", kind: "RECOVERY" });

    expect(result.personId).toBe(personId);
    const [row] = await db().select().from(accessGrant);
    expect(row).toMatchObject({ personId, issuedById: null, kind: "RECOVERY" });
  });

  it("queda auditado como emisión del sistema, sin emisor", async () => {
    await seedMember("arranque@eafit.edu.co");

    await bootstrapAccess({ email: "arranque@eafit.edu.co" });

    const [audit] = await auditRows("access-grant.issued");
    expect(audit?.actorId).toBeNull();
    const [row] = await db().select().from(accessGrant);
    expect(row?.issuedById).toBeNull();
    expect(row?.kind).toBe("ACTIVATION");
  });

  it("acepta RECOVERY para quien ya tiene contraseña", async () => {
    const personId = await seedMember("arranque@eafit.edu.co");
    const previous = "caracol anterior 91";
    await seedCredential(personId, previous);

    const result = await bootstrapAccess({ email: "arranque@eafit.edu.co", kind: "RECOVERY" });

    expect(result.url).toContain("/activar/");
    const [row] = await db().select().from(accessGrant);
    expect(row?.kind).toBe("RECOVERY");
    expect(
      await consumeAccessGrant({
        token: result.url.split("/activar/")[1] ?? "",
        password: "caracol renovado 92",
        ip: null,
        userAgent: null,
      }),
    ).toMatchObject({ ok: true });
    const stored = (await findPasswordHash(personId)) ?? "";
    expect(await verifyPassword(stored, "caracol renovado 92")).toBe(true);
    expect(await verifyPassword(stored, previous)).toBe(false);
  });

  it("rechaza un correo que no puede entrar y no deja rastro", async () => {
    await seedMember("retirada@eafit.edu.co", "INACTIVE");
    const before = await writtenRows();

    await expect(bootstrapAccess({ email: "retirada@eafit.edu.co" })).rejects.toThrow(
      BootstrapAccessError,
    );
    await expect(bootstrapAccess({ email: "nadie@eafit.edu.co" })).rejects.toThrow(
      BootstrapAccessError,
    );
    expect(await db().select().from(accessGrant)).toEqual([]);
    expect(await writtenRows()).toEqual(before);
  });

  it("rechaza una entrada mal formada sin decir por qué en detalle", async () => {
    // Contra un error y no contra una cadena: así el mensaje tiene que ser ese completo, sin nada más.
    const usage = new BootstrapAccessError("Uso: --email <correo institucional> [--kind RECOVERY]");
    await expect(bootstrapAccess({ email: "no-es-un-correo" })).rejects.toThrow(usage);
    await expect(bootstrapAccess({})).rejects.toThrow(usage);
  });
});
