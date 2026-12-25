import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  applyRosterImportAs,
  changeMembershipStatusAs,
  createRosterPreviewAs,
  reactivateMembershipAs,
} from "@/modules/people";
import { membership } from "@/modules/people/schema";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { seedMember, seedTerm } from "../factories";
import { firstThenSecond, holdPerson, outcome } from "../helpers/locks";
import { truncateAll } from "./db";

// ADR-120, los otros dos caminos del ciclo de membresía: cambiar el estado y reactivar hacen cola
// detrás de una importación del roster que ya pasó por la persona, igual que anonimizar y dar de
// baja (`roster-anonymize-locks.test.ts`). Deciden con lo que la importación confirmó, y ninguno
// responde con un error sin traducir.

const LEAVING_EMAIL = "prueba.sale@eafit.edu.co";
const STAYING_EMAIL = "prueba.sigue@eafit.edu.co";

async function statusOf(personId: string) {
  const [row] = await getDb()
    .select({ status: membership.status })
    .from(membership)
    .where(eq(membership.personId, personId));
  return row?.status;
}

/** El roster ya dio de baja a la persona y espera la fila siguiente; el comando llega detrás. */
async function behindTheImport(
  command: (admin: { personId: string; ip: null }, personId: string) => Promise<unknown>,
) {
  const termId = await seedTerm();
  const admin = { personId: await seedMember("admin.roster@eafit.edu.co"), ip: null };
  const leaving = await seedMember(LEAVING_EMAIL);
  const staying = await seedMember(STAYING_EMAIL);
  const bytes = new TextEncoder().encode(
    `${["CORREO;ESTADO", `${LEAVING_EMAIL};Retirado`, `${STAYING_EMAIL};Activo`].join("\r\n")}\r\n`,
  );
  const { jobId } = await createRosterPreviewAs(admin, {
    filename: "estados.csv",
    contentType: "text/csv",
    bytes,
    termId,
  });
  // La importación es una sola transacción: da de baja a la primera persona y se queda esperando la
  // fila de la segunda, que alguien retiene, con el candado del ciclo de la primera todavía tomado.
  const results = await firstThenSecond(
    await holdPerson(staying),
    () => applyRosterImportAs(admin, jobId),
    () => command(admin, leaving),
  );
  return { results, leaving };
}

describe("cambiar el estado o reactivar a quien el roster acaba de dar de baja", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("el cambio de estado que llega detrás responde, con un error de dominio, que esa persona ya está de baja", async () => {
    const { results, leaving } = await behindTheImport((admin, personId) =>
      changeMembershipStatusAs(admin, personId, { to: "HONORARY", reason: "Pasa a honoraria" }),
    );

    expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
    const [, rejected] = results as [unknown, PromiseRejectedResult];
    expect(rejected.reason).toBeInstanceOf(DomainError);
    expect((rejected.reason as Error).message).toBe(t("T-3258"));
    expect(await statusOf(leaving)).toBe("INACTIVE");
  });

  it("la reactivación que llega detrás la deja activa, sin error", async () => {
    const { results, leaving } = await behindTheImport((admin, personId) =>
      reactivateMembershipAs(admin, personId, { reason: "Vuelve" }),
    );

    expect(results.map(outcome)).toEqual(["ok", "ok"]);
    expect(await statusOf(leaving)).toBe("ACTIVE");
  });
});
