import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { pruneIdentity } from "@/modules/identity/domain/maintenance";
import { hashToken } from "@/modules/identity/domain/pure";
import { accessGrant, loginAttempt, session } from "@/modules/identity/schema";
import { seedAccount } from "../helpers/accounts";
import { db, truncateAll } from "./db";

// La depuración diaria también limpia lo que ADR-051 agrega: intentos de ingreso y enlaces que ya
// no pueden servir. Lo que se conserva de un enlace vive en la auditoría, no en su fila.

const DAY = 24 * 60 * 60_000;

describe("pruneIdentity", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("borra los intentos viejos y conserva los de la ventana", async () => {
    const now = new Date();
    await db()
      .insert(loginAttempt)
      .values([
        {
          email: "viejo@eafit.edu.co",
          ip: "1.1.1.1",
          createdAt: new Date(now.getTime() - 2 * DAY),
        },
        {
          email: "nuevo@eafit.edu.co",
          ip: "1.1.1.1",
          createdAt: new Date(now.getTime() - 60_000),
        },
      ]);

    const result = await pruneIdentity(now);

    expect(result.attempts).toBe(1);
    const remaining = await db().select({ email: loginAttempt.email }).from(loginAttempt);
    expect(remaining.map((row) => row.email)).toEqual(["nuevo@eafit.edu.co"]);
  });

  it("borra los enlaces vencidos y los consumidos hace más de un día, no el que sigue vivo", async () => {
    const now = new Date();
    const personId = await seedAccount("enlaces@eafit.edu.co");
    await db()
      .insert(accessGrant)
      .values([
        {
          personId,
          kind: "ACTIVATION",
          tokenHash: hashToken("vencido"),
          expiresAt: new Date(now.getTime() - 2 * DAY),
        },
        {
          personId,
          kind: "RECOVERY",
          tokenHash: hashToken("consumido"),
          expiresAt: new Date(now.getTime() + 30 * 60_000),
          consumedAt: new Date(now.getTime() - 2 * DAY),
        },
        {
          personId,
          kind: "RECOVERY",
          tokenHash: hashToken("vivo"),
          expiresAt: new Date(now.getTime() + 30 * 60_000),
        },
      ]);

    const result = await pruneIdentity(now);

    expect(result.grants).toBe(2);
    const remaining = await db().select({ tokenHash: accessGrant.tokenHash }).from(accessGrant);
    expect(remaining.map((row) => row.tokenHash)).toEqual([hashToken("vivo")]);
  });

  it("sigue borrando las sesiones vencidas", async () => {
    const now = new Date();
    const personId = await seedAccount("sesiones@eafit.edu.co");
    await db()
      .insert(session)
      .values([
        {
          personId,
          tokenHash: hashToken("vieja"),
          expiresAt: new Date(now.getTime() - 60_000),
          otpVerifiedAt: now,
        },
        {
          personId,
          tokenHash: hashToken("viva"),
          expiresAt: new Date(now.getTime() + DAY),
          otpVerifiedAt: now,
        },
      ]);

    const result = await pruneIdentity(now);

    expect(result.sessions).toBe(1);
    const [remaining] = await db()
      .select({ tokenHash: session.tokenHash })
      .from(session)
      .where(eq(session.personId, personId));
    expect(remaining?.tokenHash).toBe(hashToken("viva"));
  });
});
