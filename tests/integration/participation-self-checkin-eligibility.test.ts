import { eq } from "drizzle-orm";
import type { ReactNode } from "react";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { checkInSelfAs } from "@/modules/participation";
import { occasion } from "@/modules/participation/schema";
import { term } from "@/modules/terms/schema";
import { t } from "@/shared/copy";
import { formatDate, formatTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { currentTermCode, seedMembership, seedOccasion, seedPerson, seedTerm } from "../factories";
import { memberActor } from "../factories/actor";
import { elements } from "../helpers/react-tree";
import { session } from "../helpers/session";
import { db, truncateAll } from "./db";

// El registro propio (ADR-035) responde dos veces a la misma pregunta: el comando decide si la
// asistencia nace y la pantalla de `/a/[publicId]` decide qué texto o formulario muestra antes de
// que la persona toque nada. Esta matriz fija, por cada motivo de rechazo y por el caso que pasa,
// las dos respuestas juntas. La pantalla se monta entera contra Postgres; solo se reemplaza quién
// tiene la sesión.

type Status = "ACTIVE" | "ON_LEAVE" | "HONORARY" | "INACTIVE";

const { default: CheckInPage } = await import("@/app/a/[publicId]/page");

const FORM = "el formulario de registro";

/** Lo que la pantalla le muestra a la persona: el formulario o el texto que lo reemplaza. */
async function shown(publicId: string, search: Record<string, string> = {}): Promise<string> {
  const tree: ReactNode = await CheckInPage({
    params: Promise.resolve({ publicId }),
    searchParams: Promise.resolve(search),
  });
  const all = elements(tree);
  if (all.some((item) => item.type === ActionForm)) {
    return FORM;
  }
  const text = all.find((item) => item.type === "p")?.props.children;
  return typeof text === "string" ? text : "(nada)";
}

const HOUR = 3_600_000;

interface Case {
  /** Quién abre el QR: su membresía (o ninguna) y si entró a la OE en el término de la ocasión. */
  who: { status: Status | null; isNew: boolean };
  occasion: {
    status?: "DRAFT" | "OPEN" | "CLOSED" | "CANCELLED";
    termClosed?: boolean;
    window?: "sin abrir" | "cerrada";
    newMembersOnly?: boolean;
    codeRequired?: boolean;
  };
  /** Lo que responde `checkInSelfAs`: `ok` o el motivo. */
  command: string;
  /** Lo que muestra la pantalla antes de enviar nada. */
  screen: (opensAt: Date) => string;
}

const active = { status: "ACTIVE", isNew: true } as const;
const veteran = { status: "ACTIVE", isNew: false } as const;
const honorary = { status: "HONORARY", isNew: false } as const;
const onLeave = { status: "ON_LEAVE", isNew: true } as const;
const departed = { status: "INACTIVE", isNew: true } as const;
const departedVeteran = { status: "INACTIVE", isNew: false } as const;
const withoutMembership = { status: null, isNew: false } as const;

const says = (text: string) => () => text;
const notOpenUntil = (opensAt: Date) =>
  t("T-097", { fecha: formatDate(opensAt), hora: formatTime(opensAt) });
const form = () => FORM;
const notActive = () => t("T-3269");

async function seedCase(item: Case) {
  const termId = await seedTerm(currentTermCode());
  const previousTermId = await seedTerm("2019-1");
  // Quien salió queda como lo deja la baja de hoy: exalumno y con el término vigente de último
  // semestre, también cuando entró en uno anterior.
  const personId = await seedPerson(
    "quien.registra@eafit.edu.co",
    item.who.status === "INACTIVE" ? { stage: "ALUMNI" } : {},
  );
  if (item.who.status) {
    await seedMembership(
      personId,
      item.who.isNew ? termId : previousTermId,
      item.who.status,
      item.who.status === "INACTIVE" ? { lastTermId: termId } : {},
    );
  }
  const now = Date.now();
  const window =
    item.occasion.window === "sin abrir"
      ? { checkInOpensAt: new Date(now + HOUR), checkInClosesAt: new Date(now + 2 * HOUR) }
      : item.occasion.window === "cerrada"
        ? { checkInOpensAt: new Date(now - 2 * HOUR), checkInClosesAt: new Date(now - HOUR) }
        : {};
  const seeded = await seedOccasion(termId, {
    status: item.occasion.status ?? "OPEN",
    newMembersOnly: item.occasion.newMembersOnly ?? false,
    requireRotatingCode: item.occasion.codeRequired ?? false,
    rotatingSecret: item.occasion.codeRequired ? "secreto-de-prueba" : null,
    ...window,
  });
  if (item.occasion.termClosed) {
    await db().update(term).set({ pointsClosedAt: new Date() }).where(eq(term.id, termId));
  }
  const [row] = await db().select().from(occasion).where(eq(occasion.id, seeded.id));
  if (!row) throw new Error("seed case");
  session.actor = memberActor(personId, { membershipStatus: item.who.status ?? "INACTIVE" });
  return { personId, row };
}

const CASES: Record<string, Case> = {
  // Un motivo por fila, con una persona activa que entró este semestre.
  "una ocasión en borrador no recibe registros": {
    who: active,
    occasion: { status: "DRAFT" },
    command: "DRAFT",
    screen: says(t("T-526")),
  },
  "una ocasión cancelada no recibe registros": {
    who: active,
    occasion: { status: "CANCELLED" },
    command: "CANCELLED",
    screen: says(t("T-524")),
  },
  "una ocasión cerrada no recibe registros": {
    who: active,
    occasion: { status: "CLOSED" },
    command: "CLOSED",
    screen: says(t("T-096")),
  },
  "con los puntos del término cerrados no hay registro": {
    who: active,
    occasion: { termClosed: true },
    command: "TERM_CLOSED",
    screen: says(t("T-525")),
  },
  "antes de la ventana responde cuándo abre": {
    who: active,
    occasion: { window: "sin abrir" },
    command: "NOT_OPEN_YET",
    screen: notOpenUntil,
  },
  "después de la ventana el registro ya cerró": {
    who: active,
    occasion: { window: "cerrada" },
    command: "WINDOW_CLOSED",
    screen: says(t("T-096")),
  },
  "una veterana no entra a una ocasión solo para nuevos": {
    who: veteran,
    occasion: { newMembersOnly: true },
    command: "NEW_MEMBERS_ONLY",
    screen: says(t("T-523")),
  },

  // Los casos que pasan.
  "quien entró este semestre se registra en una ocasión solo para nuevos": {
    who: active,
    occasion: { newMembersOnly: true },
    command: "ok",
    screen: form,
  },
  "una persona activa se registra": {
    who: veteran,
    occasion: {},
    command: "ok",
    screen: form,
  },
  "una persona honoraria se registra": {
    who: honorary,
    occasion: {},
    command: "ok",
    screen: form,
  },

  // El código rotativo va después de la elegibilidad y es solo del comando: la pantalla lo pide.
  "la ocasión con código rotativo muestra el formulario y el comando pide el código": {
    who: active,
    occasion: { codeRequired: true },
    command: "CODE_REQUIRED",
    screen: form,
  },
  "solo nuevos se responde antes de pedir el código": {
    who: veteran,
    occasion: { newMembersOnly: true, codeRequired: true },
    command: "NEW_MEMBERS_ONLY",
    screen: says(t("T-523")),
  },

  // El orden cuando aplican varios motivos: estado, término, ventana, membresía, solo nuevos.
  "el estado de la ocasión se responde antes que el término y la ventana": {
    who: veteran,
    occasion: { status: "DRAFT", termClosed: true, window: "cerrada", newMembersOnly: true },
    command: "DRAFT",
    screen: says(t("T-526")),
  },
  "el término cerrado se responde antes que la ventana": {
    who: veteran,
    occasion: { termClosed: true, window: "cerrada", newMembersOnly: true },
    command: "TERM_CLOSED",
    screen: says(t("T-525")),
  },
  "la ventana cerrada se responde antes que solo nuevos": {
    who: veteran,
    occasion: { window: "cerrada", newMembersOnly: true },
    command: "WINDOW_CLOSED",
    screen: says(t("T-096")),
  },
  "la ventana sin abrir se responde antes que la membresía": {
    who: departed,
    occasion: { window: "sin abrir" },
    command: "NOT_OPEN_YET",
    screen: notOpenUntil,
  },

  // En licencia la pantalla dice T-2041 antes de mirar la ocasión; el comando sigue su orden.
  "en licencia el comando no la admite y la pantalla dice que la acción no está disponible": {
    who: onLeave,
    occasion: {},
    command: "NOT_ELIGIBLE",
    screen: says(t("T-2041")),
  },
  "en licencia y con la ocasión cerrada la pantalla sigue hablando de la licencia": {
    who: onLeave,
    occasion: { status: "CLOSED" },
    command: "CLOSED",
    screen: says(t("T-2041")),
  },

  // Una membresía que no admite el registro. Ninguna sesión llega acá: de baja o sin membresía no
  // se entra (`SIGN_IN_STATUSES`). El comando es la autoridad; la pantalla responde lo mismo.
  "de baja el comando no la admite": {
    who: departed,
    occasion: {},
    command: "NOT_ELIGIBLE",
    screen: notActive,
  },
  "de baja la membresía se responde antes que solo nuevos": {
    who: departedVeteran,
    occasion: { newMembersOnly: true },
    command: "NOT_ELIGIBLE",
    screen: notActive,
  },
  "de baja y nueva en una ocasión solo para nuevos tampoco se registra": {
    who: departed,
    occasion: { newMembersOnly: true },
    command: "NOT_ELIGIBLE",
    screen: notActive,
  },
  "de baja la membresía se responde antes de pedir el código": {
    who: departed,
    occasion: { codeRequired: true },
    command: "NOT_ELIGIBLE",
    screen: notActive,
  },
  "sin membresía el comando no la admite": {
    who: withoutMembership,
    occasion: {},
    command: "NOT_ELIGIBLE",
    screen: notActive,
  },
  "sin membresía la falta de membresía se responde antes que solo nuevos": {
    who: withoutMembership,
    occasion: { newMembersOnly: true },
    command: "NOT_ELIGIBLE",
    screen: notActive,
  },
};

describe("registro propio: lo que responde el comando y lo que muestra la pantalla", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it.each(Object.entries(CASES))("%s", async (_title, item) => {
    const { personId, row } = await seedCase(item);

    // La pantalla primero: todavía no hay asistencia y no escribe nada.
    expect(await shown(row.publicId), "pantalla").toBe(item.screen(row.checkInOpensAt));

    const result = await checkInSelfAs({ personId, ip: null }, { publicId: row.publicId });
    expect(result.ok ? "ok" : result.reason, "comando").toBe(item.command);
    if (!result.ok && result.reason === "NOT_OPEN_YET") {
      expect(result.opensAt).toEqual(row.checkInOpensAt);
    }
  });

  it("un enlace que no es de ninguna ocasión responde lo mismo en los dos lados", async () => {
    const termId = await seedTerm(currentTermCode());
    const personId = await seedPerson("quien.registra@eafit.edu.co");
    await seedMembership(personId, termId);
    session.actor = memberActor(personId);

    expect(await shown("zzzzzzzzzz")).toBe(t("T-527"));
    expect(await checkInSelfAs({ personId, ip: null }, { publicId: "zzzzzzzzzz" })).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });
  });

  it("quien ya se registró lo sabe aunque la ocasión haya cerrado después", async () => {
    const { personId, row } = await seedCase({
      who: active,
      occasion: {},
      command: "ok",
      screen: form,
    });
    expect((await checkInSelfAs({ personId, ip: null }, { publicId: row.publicId })).ok).toBe(true);
    await db().update(occasion).set({ status: "CLOSED" }).where(eq(occasion.id, row.id));

    expect(await shown(row.publicId)).toBe(t("T-095"));
    const again = await checkInSelfAs({ personId, ip: null }, { publicId: row.publicId });
    expect(again.ok ? "ok" : again.reason).toBe("ALREADY");
  });

  it("el `r=inactivo` de la dirección sigue eligiendo su texto (ADR-120 regla 6)", async () => {
    const { row } = await seedCase({
      who: active,
      occasion: {},
      command: "ok",
      screen: form,
    });

    expect(await shown(row.publicId, { r: "inactivo" })).toBe(notActive());
  });
});
