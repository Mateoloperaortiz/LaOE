import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import {
  balanceFor,
  cancelOccasionAs,
  checkInSelfAs,
  closeOccasionAs,
  findCheckIn,
  hostCheckInAs,
} from "@/modules/participation";
import { OCCASION_STATUSES } from "@/modules/participation/domain/occasion-pure";
import { challenge } from "@/modules/participation/schema";
import { t, tLabels } from "@/shared/copy";
import { seedChallenge, seedMember, seedOccasion, seedTerm } from "../factories";
import { decideInOwnOccasion } from "../helpers/check-ins";
import { firstThenSecond, type Held, holdTransaction, outcome } from "../helpers/locks";
import { truncateAll } from "./db";

// ADR-119: una asistencia no nace ni se reaprueba en una ocasión cancelada. Crear y decidir leen el
// estado de la ocasión con su fila tomada, después del término: la cancelación que va en curso se
// espera y se encuentra ya hecha.

const POINTS = 10;
const NAME = "Persona Sintética";

/** La ocasión cancelada como la nombra el error de transición (T-578). */
const cancelled = t("T-578", {
  estado: (tLabels("T-568", OCCASION_STATUSES).CANCELLED ?? "").toLowerCase(),
});

async function setup(approval: "AUTO" | "MANUAL") {
  const termId = await seedTerm();
  const admin = { personId: await seedMember("gh.uno.cancelada@eafit.edu.co"), ip: null };
  const other = { personId: await seedMember("gh.dos.cancelada@eafit.edu.co"), ip: null };
  const occasion = await seedOccasion(termId, { points: POINTS, approval });
  await seedChallenge(termId, { kind: "PRESENTIAL", occasionId: occasion.id, passPercent: null });
  return { termId, admin, other, occasion };
}

type Fixture = Awaited<ReturnType<typeof setup>>;

/**
 * Retiene el reto presencial: la cancelación se detiene ahí con la ocasión ya cancelada dentro de su
 * transacción y todas sus asistencias tomadas. Hace falta una asistencia viva para que llegue hasta
 * el reto: la de un testigo.
 */
async function holdPresenceChallenge(f: Fixture): Promise<Held> {
  const witnessId = await seedMember("testigo.cancelada@eafit.edu.co");
  await hostCheckInAs(f.admin, {
    occasionId: f.occasion.id,
    personId: witnessId,
    personName: NAME,
    source: "HOST",
  });
  return holdTransaction((tx) =>
    tx
      .select({ id: challenge.id })
      .from(challenge)
      .where(eq(challenge.occasionId, f.occasion.id))
      .for("update"),
  );
}

/** Lanza `command` con la cancelación de la ocasión a medias y dice cómo terminó, ya cancelada. */
async function whileCancelling<T>(
  f: Fixture,
  command: () => Promise<T>,
): Promise<PromiseSettledResult<T>> {
  const [cancellation, result] = await firstThenSecond(
    await holdPresenceChallenge(f),
    () => cancelOccasionAs(f.other, f.occasion.id, "Cancelación sintética"),
    command,
  );
  expect(outcome(cancellation)).toBe("ok");
  return result;
}

async function rejectedAttendance(f: Fixture, email: string) {
  const personId = await seedMember(email);
  const attendance = await checkInSelfAs({ personId, ip: null }, { publicId: f.occasion.publicId });
  if (!attendance.ok) throw new Error("la asistencia no se registró");
  await decideInOwnOccasion(f.admin, { checkInId: attendance.checkInId, decision: "REJECT" });
  return { personId, checkInId: attendance.checkInId };
}

describe("una asistencia en una ocasión cancelada", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("registrarse mientras la ocasión se cancela espera y recibe que está cancelada: no nace una asistencia", async () => {
    const f = await setup("AUTO");
    const personId = await seedMember("miembro.llega.cancelada@eafit.edu.co");
    const registered = await whileCancelling(f, () =>
      checkInSelfAs({ personId, ip: null }, { publicId: f.occasion.publicId }),
    );

    expect(registered).toEqual({
      status: "fulfilled",
      value: { ok: false, reason: "CANCELLED" },
    });
    expect(await findCheckIn(f.occasion.id, personId)).toBeNull();
    expect(await balanceFor(personId, f.termId)).toBe(0);
  });

  it("el organizador que registra mientras la ocasión se cancela espera y recibe que no está abierta", async () => {
    const f = await setup("AUTO");
    const personId = await seedMember("miembro.puerta.cancelada@eafit.edu.co");
    const registered = await whileCancelling(f, () =>
      hostCheckInAs(f.admin, {
        occasionId: f.occasion.id,
        personId,
        personName: NAME,
        source: "HOST",
      }),
    );

    expect(outcome(registered)).toBe(t("T-620"));
    expect(await findCheckIn(f.occasion.id, personId)).toBeNull();
    expect(await balanceFor(personId, f.termId)).toBe(0);
  });

  // DT-269: la consola respondía T-578 con el valor del enum («la ocasión está CANCELLED»).
  it("la consola que registra en una ocasión cancelada recibe su estado como lo nombra la interfaz", async () => {
    const f = await setup("AUTO");
    const personId = await seedMember("miembro.consola.cancelada@eafit.edu.co");
    await cancelOccasionAs(f.other, f.occasion.id, "Cancelación sintética");

    await expect(
      hostCheckInAs(f.admin, {
        occasionId: f.occasion.id,
        personId,
        personName: NAME,
        source: "ADMIN",
      }),
    ).rejects.toThrow(cancelled);
    expect(await findCheckIn(f.occasion.id, personId)).toBeNull();
  });

  it("un rechazo de una ocasión ya cancelada no se reaprueba ni acredita", async () => {
    const f = await setup("MANUAL");
    const a = await rejectedAttendance(f, "miembro.rechazo.cancelada@eafit.edu.co");
    await cancelOccasionAs(f.other, f.occasion.id, "Cancelación sintética");

    await expect(
      decideInOwnOccasion(f.admin, {
        checkInId: a.checkInId,
        decision: "APPROVE",
        seenStatus: "REJECTED",
      }),
    ).rejects.toThrow(cancelled);

    expect((await findCheckIn(f.occasion.id, a.personId))?.status).toBe("REJECTED");
    expect(await balanceFor(a.personId, f.termId)).toBe(0);
  });

  it("reaprobar un rechazo mientras la ocasión se cancela espera y recibe que está cancelada", async () => {
    const f = await setup("MANUAL");
    const a = await rejectedAttendance(f, "miembro.vuelve.cancelada@eafit.edu.co");
    const approved = await whileCancelling(f, () =>
      decideInOwnOccasion(f.admin, {
        checkInId: a.checkInId,
        decision: "APPROVE",
        seenStatus: "REJECTED",
      }),
    );

    expect(outcome(approved)).toBe(cancelled);
    expect((await findCheckIn(f.occasion.id, a.personId))?.status).toBe("REJECTED");
    expect(await balanceFor(a.personId, f.termId)).toBe(0);
  });

  it("una pendiente de una ocasión cerrada se sigue aprobando: la regla es de la cancelada", async () => {
    const f = await setup("MANUAL");
    const personId = await seedMember("miembro.cerrada.cancelada@eafit.edu.co");
    const attendance = await checkInSelfAs(
      { personId, ip: null },
      { publicId: f.occasion.publicId },
    );
    if (!attendance.ok) throw new Error("la asistencia no se registró");
    await closeOccasionAs(f.admin, f.occasion.id);

    await decideInOwnOccasion(f.admin, { checkInId: attendance.checkInId, decision: "APPROVE" });

    expect((await findCheckIn(f.occasion.id, personId))?.status).toBe("APPROVED");
    expect(await balanceFor(personId, f.termId)).toBe(POINTS);
  });
});
