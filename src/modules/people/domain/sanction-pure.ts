import { addDays, addMonths, addYears } from "@/shared/lib/dates-pure";
import type { sanction } from "../schema";

// Faltas y sanciones sin I/O (Regl. cap. 9 y Anexo 1; ADR-060): duraciones, vigencia, suspensión de
// derechos y la advertencia de expulsión que el cierre convierte en propuesta.

export const SANCTION_KINDS = ["WARNING", "MINOR", "MAJOR", "SUSPENSION", "OFFICE_BAN"] as const;

export type SanctionKind = (typeof SANCTION_KINDS)[number];

/**
 * Lo que registra la dirección de un comité (Regl. art. 70 par. 2; ADR-060): la suspensión y la
 * inhabilidad las decide GH (Regl. art. 59, 63 y 64).
 */
export const COMMITTEE_SANCTION_KINDS: readonly SanctionKind[] = ["WARNING", "MINOR", "MAJOR"];

/**
 * Desde dónde se registra una sanción, que todo llamador declara (ADR-112): quien decide por la VP de
 * Gestión Humana, sin restricción de tipo ni de comité, o la dirección de un comité en un término.
 */
export type SanctionScope = { by: "GH" } | { by: "COMMITTEE"; committeeId: string; termId: string };

/** Días calendario de suspensión de derechos y beneficios (Regl. art. 70.1 y 70.2). */
export const SUSPENSION_DAYS: Partial<Record<SanctionKind, number>> = { WARNING: 7, MINOR: 20 };

/** Una suspensión explícita no supera un mes calendario (Regl. art. 59). */
const MAX_SUSPENSION_MONTHS = 1;

/** Toda falta vence al año de asignada (Regl. art. 70 par. 3); la inhabilidad dura un año (art. 63 y 64). */
const VALIDITY_YEARS = 1;

export interface SanctionLike {
  kind: SanctionKind;
  /** Solo la avalada tiene efecto; sin estado se toma como avalada, porque esas lecturas ya filtran. */
  status?: (typeof sanction.$inferSelect)["status"];
  occurredOn: string;
  suspendedFrom: string | null;
  suspendedUntil: string | null;
  expiresOn: string;
  revokedAt: Date | null;
}

export interface DerivedDates {
  suspendedFrom: string | null;
  suspendedUntil: string | null;
  expiresOn: string;
}

/**
 * Fechas de una sanción a partir del tipo y la fecha de la falta: la suspensión de un llamado o una
 * leve empieza el mismo día; una suspensión explícita lleva su fin; la vigencia es de un año.
 */
export function deriveDates(
  kind: SanctionKind,
  occurredOn: string,
  suspendedUntil: string | null,
): DerivedDates | { error: "T-2241" } {
  const expiresOn = addYears(occurredOn, VALIDITY_YEARS);
  if (kind === "SUSPENSION") {
    if (
      !suspendedUntil ||
      suspendedUntil < occurredOn ||
      suspendedUntil > addMonths(occurredOn, MAX_SUSPENSION_MONTHS)
    ) {
      return { error: "T-2241" };
    }
    return { suspendedFrom: occurredOn, suspendedUntil, expiresOn };
  }
  const days = SUSPENSION_DAYS[kind];
  if (days === undefined) {
    return { suspendedFrom: null, suspendedUntil: null, expiresOn };
  }
  return { suspendedFrom: occurredOn, suspendedUntil: addDays(occurredOn, days), expiresOn };
}

/** Viva: avalada, no revocada y sin vencer al día dado. */
export function isLive(item: SanctionLike, onKey: string): boolean {
  return (
    (item.status ?? "APPROVED") === "APPROVED" &&
    item.revokedAt === null &&
    item.occurredOn <= onKey &&
    item.expiresOn >= onKey
  );
}

/** Derechos y beneficios suspendidos ese día: hasta cuándo, o nulo. */
export function suspendedUntil(items: ReadonlyArray<SanctionLike>, onKey: string): string | null {
  const ends = items.flatMap((item) =>
    isLive(item, onKey) &&
    item.suspendedFrom !== null &&
    item.suspendedUntil !== null &&
    item.suspendedFrom <= onKey &&
    onKey <= item.suspendedUntil
      ? [item.suspendedUntil]
      : [],
  );
  return ends.sort().at(-1) ?? null;
}

/** Inhabilitado para cargos directivos ese día (Regl. art. 63 y 64). */
export function hasOfficeBan(items: ReadonlyArray<SanctionLike>, onKey: string): boolean {
  return items.some((item) => item.kind === "OFFICE_BAN" && isLive(item, onKey));
}

/** Una falta grave viva más cualquier otra sanción viva: expulsión (Regl. art. 70.3). */
export function expulsionWarning(items: ReadonlyArray<SanctionLike>, onKey: string): boolean {
  const live = items.filter((item) => isLive(item, onKey));
  return live.some((item) => item.kind === "MAJOR") && live.length >= 2;
}

/** En el orden de T-2243. */
export const SANCTION_STATES = ["LIVE", "EXPIRED", "REVOKED", "PENDING", "REJECTED"] as const;
export type SanctionState = (typeof SANCTION_STATES)[number];

export function sanctionState(item: SanctionLike, onKey: string): SanctionState {
  if (item.status === "PENDING" || item.status === "REJECTED") {
    return item.status;
  }
  if (item.revokedAt !== null) {
    return "REVOKED";
  }
  return item.expiresOn >= onKey ? "LIVE" : "EXPIRED";
}
