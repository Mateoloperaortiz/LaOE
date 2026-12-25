import { inArray, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  getCampaign,
  listMessagesFor,
  listRecipients,
  runCampaignTick,
  setMailTransportsForTests,
} from "@/modules/comms";
import { requestOtp } from "@/modules/identity";
import { anonymizePersonAs, requestDeletionAs } from "@/modules/people";
import { anonymizePerson } from "@/modules/people/domain/membership";
import { person } from "@/modules/people/schema";
import type { MailMessage } from "@/shared/adapters/mail";
import { withTimeout } from "@/shared/lib/timeout";
import {
  mailGate,
  type Recipient,
  scheduleCampaignAt,
  seedCampaignParts,
  seedRecipient,
  setPerMinute,
  untilHeld,
} from "../helpers/campaigns";
import { mailInto } from "../helpers/comms";
import { type Held, holdCommand, queuedForLock, waitingOn } from "../helpers/locks";
import { drainOutbox } from "../helpers/outbox";
import { warmPool } from "../helpers/pool";
import { truncateAll } from "./db";

// El correo de una campaña y el del código de ingreso cuando la persona se anonimiza mientras salen
// (ADR-120). La limpieza de `comms` corre una sola vez, al procesar `person.anonymized`: el
// registro que se escriba después queda para siempre a nombre de alguien anonimizado. Los dos
// correos viajan sin transacción abierta (ADR-115; el código sale dentro del request), así que a la
// persona se la retiene solo para escribir el registro. El proveedor de correo es el de pruebas y
// se deja retener; el lote, el pedido del código, la anonimización y el poller son los reales.

const admin = { personId: null, ip: null };
// La hora programada queda en el futuro del reloj real: así programar no encola el arranque inmediato
// y el tick corre con el instante que le pasa la prueba.
const DUE = new Date(Date.now() + 3_600_000);

const mails: MailMessage[] = [];
/** Los correos que el proveedor tiene retenidos ahora mismo. */
const held: MailMessage[] = [];
/** Qué correos retiene el proveedor hasta que la prueba suelte `gate`, por orden de llegada. */
let holds: (call: number) => boolean = () => false;
let gate = mailGate();

const sentTo = () => mails.map((mail) => mail.to).sort();

/** Una campaña a todas las personas de la prueba, programada para `DUE` y con lote para todas. */
async function scheduleCampaign(): Promise<string> {
  await setPerMinute(60);
  return scheduleCampaignAt(DUE, await seedCampaignParts());
}

/**
 * Lo que hace GH desde otra llamada con el correo ya en vuelo: el pedido de borrado, la
 * anonimización y el poller que procesa `person.anonymized`. El pedido llega recién acá para que la
 * prueba no dependa de si a quien pidió el borrado le sigue saliendo el correo.
 */
async function anonymizeAndClean(personId: string): Promise<void> {
  await requestDeletionAs({ personId, ip: null });
  await anonymizePersonAs(admin, personId);
  await drainOutbox();
}

/** Espera al correo retenido, o falla si el envío termina sin llegar al proveedor. */
async function waitForHeldMail(sending: Promise<unknown>): Promise<void> {
  await untilHeld(gate, sending);
  expect(held).toHaveLength(1);
}

/** Anonimiza y limpia mientras `sending` tiene su correo retenido en el proveedor, y después lo suelta. */
async function anonymizeWhileInFlight(personId: string, sending: Promise<unknown>): Promise<void> {
  let cleaning: Promise<unknown> = Promise.resolve();
  try {
    await waitForHeldMail(sending);
    cleaning = anonymizeAndClean(personId);
    // La otra llamada ya hizo lo que podía: terminó, o espera un candado de quien envía.
    await queuedForLock(1, cleaning);
  } finally {
    gate.release();
    // Espera a las dos incluso si una falla; después propaga el rechazo, si lo hubo.
    await Promise.allSettled([sending, cleaning]);
    await Promise.all([sending, cleaning]);
  }
  await drainOutbox();
}

describe("el correo de una campaña y el del código de ingreso mientras la persona se anonimiza", () => {
  // El lote por minuto que `scheduleCampaign` cambia no se repone a mano: el vaciado de la prueba
  // siguiente devuelve la configuración a la foto de la migración (ADR-124).
  beforeEach(async () => {
    await truncateAll();
    mails.length = 0;
    held.length = 0;
    holds = () => false;
    gate = mailGate();
    setMailTransportsForTests({
      primary: mailInto(mails, async (mail, call) => {
        if (holds(call)) {
          held.push(mail);
          await gate.hold();
        }
        return `re_${call}`;
      }),
      overflow: null,
    });
  });
  afterAll(async () => {
    setMailTransportsForTests(undefined);
    await closeDb();
  });

  it("el correo de una campaña que sale mientras la persona se anonimiza no queda registrado a su nombre", async () => {
    const nora = await seedRecipient("nora");
    const campaignId = await scheduleCampaign();
    await warmPool(6);
    holds = () => true;

    await anonymizeWhileInFlight(nora.id, runCampaignTick(DUE));

    // El correo que ya estaba saliendo salió: la persona todavía no estaba anonimizada.
    expect(sentTo()).toEqual([nora.email]);
    expect(await listMessagesFor(nora.id)).toEqual([]);
    // El lote marcó lo que respondió el proveedor y cerró la campaña, como siempre.
    expect((await listRecipients(campaignId)).rows).toMatchObject([
      { personId: nora.id, status: "SENT", messageId: null },
    ]);
    expect(await getCampaign(campaignId)).toMatchObject({ status: "SENT", sentCount: 1 });
  });

  it("el registro del correo de una campaña espera a la anonimización que ya empezó y no se escribe", async () => {
    const nora = await seedRecipient("campana.espera");
    const campaignId = await scheduleCampaign();
    await warmPool(6);
    holds = () => true;
    let tickDone = false;
    const sending = runCampaignTick(DUE).finally(() => {
      tickDone = true;
    });
    let anonymizing: Held | null = null;
    try {
      await waitForHeldMail(sending);
      await requestDeletionAs({ personId: nora.id, ip: null });
      // La anonimización queda escrita y sin confirmar: tiene tomada la fila de la persona.
      const pending = await holdCommand(admin, (ctx) => anonymizePerson(ctx, nora.id));
      anonymizing = pending;
      gate.release();
      // El proveedor ya respondió: el lote espera esa fila para registrar, o terminó sin esperarla.
      await expect.poll(async () => tickDone || (await waitingOn(pending.pid)) > 0).toBe(true);
    } finally {
      gate.release();
      anonymizing?.release();
      await Promise.allSettled([sending, anonymizing?.done]);
      await Promise.all([sending, anonymizing?.done]);
    }

    // Todavía no corrió la limpieza de `person.anonymized`, y no tiene nada que llevarse.
    expect(await listMessagesFor(nora.id)).toEqual([]);
    expect(sentTo()).toEqual([nora.email]);
    await drainOutbox();
    expect(await listMessagesFor(nora.id)).toEqual([]);
    expect((await listRecipients(campaignId)).rows).toMatchObject([
      { personId: nora.id, status: "SENT", messageId: null },
    ]);
    expect(await getCampaign(campaignId)).toMatchObject({ status: "SENT", sentCount: 1 });
  });

  it("mientras el correo de una campaña viaja, el lote no retiene a ninguna persona", async () => {
    // A la persona se la retiene de a una y solo para escribir su registro, con el proveedor ya de
    // vuelta: el lote sigue enviando sin transacción abierta.
    const members = [
      await seedRecipient("primera"),
      await seedRecipient("segunda"),
      await seedRecipient("tercera"),
    ];
    await scheduleCampaign();
    await warmPool(6);
    holds = (call) => call === 2;
    const sending = runCampaignTick(DUE);
    let free: string[] = [];
    try {
      await waitForHeldMail(sending);
      // Las filas que otra transacción puede tomar ahora mismo: las retenidas no aparecen.
      free = await getDb().transaction(async (tx) => {
        const rows = await tx
          .select({ id: person.id })
          .from(person)
          .where(
            inArray(
              person.id,
              members.map((member) => member.id),
            ),
          )
          .for("update", { skipLocked: true });
        return rows.map((row) => row.id);
      });
    } finally {
      gate.release();
      await sending;
    }

    expect(free.sort()).toEqual(members.map((member) => member.id).sort());
    expect(sentTo()).toEqual(members.map((member) => member.email).sort());
  });

  it("el código de ingreso que sale mientras la persona se anonimiza no queda registrado a su nombre", async () => {
    const nora = await seedRecipient("codigo.en.vuelo");
    await warmPool(6);
    holds = () => true;

    await anonymizeWhileInFlight(nora.id, requestOtp({ email: nora.email, ip: null }));

    // El código que ya estaba saliendo salió: la persona todavía no estaba anonimizada.
    expect(sentTo()).toEqual([nora.email]);
    expect(await listMessagesFor(nora.id)).toEqual([]);
  });

  it("los códigos que están saliendo no retienen conexiones: con tantos en vuelo como tiene el pool, la base sigue respondiendo", async () => {
    // Pedir el código es una ruta sin sesión y su correo sale dentro del request: si cada correo en
    // vuelo retuviera a su persona, y con ella una conexión, tantos pedidos como conexiones
    // dejarían a toda la casa esperando al proveedor. Por eso se retiene solo el registro.
    const size = getDb().$client.options.max ?? 10;
    const members: Recipient[] = [];
    for (let index = 0; index < size; index += 1) {
      members.push(await seedRecipient(`codigo${index}`));
    }
    await warmPool(size);
    holds = () => true;
    const asking = Promise.allSettled(
      members.map((member) => requestOtp({ email: member.email, ip: null })),
    );
    try {
      await expect.poll(() => held.length, { timeout: 5_000 }).toBe(size);
      const answered = await withTimeout(
        getDb().execute<{ ok: number }>(sql`select 1 as ok`),
        2_000,
        "una consulta con los códigos en vuelo",
      );
      expect(answered.rows).toEqual([{ ok: 1 }]);
    } finally {
      gate.release();
      await asking;
    }

    expect((await asking).map((result) => result.status)).toEqual(members.map(() => "fulfilled"));
    for (const member of members) {
      expect(await listMessagesFor(member.id)).toHaveLength(1);
    }
  });
});
