import { and, desc, eq, exists, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { consentChanged } from "@/domain-events/people";
import { requirePrivacyPolicyVersion } from "@/modules/system";
import { t } from "@/shared/copy";
import { consent, consentPurpose, person } from "../schema";

// Consentimiento versionado por propósito (ADR-014, ADR-034): una fila por aceptación; revocar estampa
// revokedAt; la versión de la política es la vigente al aceptar.

type ConsentRow = typeof consent.$inferSelect;
export type ConsentSource = ConsentRow["source"];

export const CONSENT_PURPOSES = consentPurpose.enumValues;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

const CONSENT_TEXTS = {
  MEMBERSHIP: "T-150",
  COMMUNICATIONS: "T-151",
  DIRECTORY_PHOTO: "T-152",
  MEMORIAL: "T-153",
  DATA_PROCESSING: "T-154",
} as const satisfies Record<ConsentPurpose, string>;

/** Lo que se autoriza, con la versión de la política. */
export function consentText(purpose: ConsentPurpose, version: string | null | undefined): string {
  return t(CONSENT_TEXTS[purpose], { v: version ?? "—" });
}

/** Los que la persona da y quita desde Ajustes. */
export const OPTIONAL_PURPOSES = [
  "COMMUNICATIONS",
  "DIRECTORY_PHOTO",
  "MEMORIAL",
] as const satisfies readonly ConsentPurpose[];

/** Los que muestra Ajustes: el de membresía se ve pero no se quita ahí; el de un formulario público no aparece (ADR-037). */
export const SELF_MANAGED_PURPOSES = ["MEMBERSHIP", ...OPTIONAL_PURPOSES] as const;

export function isSelfManagedPurpose(purpose: ConsentPurpose): boolean {
  return SELF_MANAGED_PURPOSES.some((managed) => managed === purpose);
}

const liveFor = (purpose: ConsentPurpose) =>
  and(eq(consent.purpose, purpose), isNull(consent.revokedAt));

export interface ConsentState {
  purpose: ConsentPurpose;
  live: ConsentRow | null;
  history: ConsentRow[];
}

/** Estado por propósito: el consentimiento vivo (si hay) y su historial. */
export async function listConsents(personId: string): Promise<ConsentState[]> {
  const rows = await getDb()
    .select()
    .from(consent)
    .where(eq(consent.personId, personId))
    .orderBy(desc(consent.acceptedAt));
  return CONSENT_PURPOSES.map((purpose) => {
    const history = rows.filter((row) => row.purpose === purpose);
    return { purpose, live: history.find((row) => row.revokedAt === null) ?? null, history };
  });
}

/** Subconsulta `exists` sobre `person` para filtrar por consentimiento vivo (galería, directorio). */
export function liveConsentExists(purpose: ConsentPurpose) {
  return exists(
    getDb()
      .select({ one: sql`1` })
      .from(consent)
      .where(and(eq(consent.personId, person.id), liveFor(purpose))),
  ).mapWith(Boolean);
}

export async function hasLiveConsent(personId: string, purpose: ConsentPurpose): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: consent.id })
    .from(consent)
    .where(and(eq(consent.personId, personId), liveFor(purpose)))
    .limit(1);
  return row !== undefined;
}

/** Quiénes, de una lista, tienen vivo el consentimiento del propósito (campañas, ADR-038). */
export async function listLiveConsentHolders(
  personIds: string[],
  purpose: ConsentPurpose,
): Promise<Set<string>> {
  const ids = [...new Set(personIds)];
  if (ids.length === 0) {
    return new Set();
  }
  const rows = await getDb()
    .select({ personId: consent.personId })
    .from(consent)
    .where(and(inArray(consent.personId, ids), liveFor(purpose)));
  return new Set(rows.map((row) => row.personId));
}

interface RecordConsentInput {
  purpose: ConsentPurpose;
  source: ConsentSource;
  ip?: string | null;
}

/** Registra un consentimiento vivo; si ya había uno, no duplica. */
export async function recordConsent(
  ctx: CommandContext,
  personId: string,
  input: RecordConsentInput,
): Promise<{ id: string; created: boolean }> {
  const [live] = await ctx.tx
    .select({ id: consent.id })
    .from(consent)
    .where(and(eq(consent.personId, personId), liveFor(input.purpose)))
    .limit(1);
  if (live) {
    return { id: live.id, created: false };
  }
  const policyVersion = await requirePrivacyPolicyVersion(
    ctx,
    input.source === "ADMIN" || input.source === "IMPORT" ? "admin" : "public",
  );
  const row = await writtenRow(
    ctx.tx
      .insert(consent)
      .values({
        personId,
        purpose: input.purpose,
        source: input.source,
        policyVersion,
        ip: input.ip ?? ctx.actor.ip ?? null,
      })
      .returning({ id: consent.id }),
  );
  await ctx.audit({
    action: "consent.granted",
    entityType: "consent",
    entityId: row.id,
    after: { personId, purpose: input.purpose, source: input.source, policyVersion },
  });
  await ctx.emit(
    eventOf(consentChanged, {
      actorId: ctx.actor.personId,
      personId,
      purpose: input.purpose,
      action: "GRANTED",
      source: input.source,
    }),
  );
  return { id: row.id, created: true };
}

/** Revoca el consentimiento vivo de un propósito; devuelve false si no había ninguno. */
export async function revokeConsent(
  ctx: CommandContext,
  personId: string,
  purpose: ConsentPurpose,
  now = new Date(),
): Promise<boolean> {
  const [row] = await ctx.tx
    .update(consent)
    .set({ revokedAt: now })
    .where(and(eq(consent.personId, personId), liveFor(purpose)))
    .returning({ id: consent.id });
  if (!row) {
    return false;
  }
  await ctx.audit({
    action: "consent.revoked",
    entityType: "consent",
    entityId: row.id,
    after: { personId, purpose },
  });
  await ctx.emit(
    eventOf(consentChanged, { actorId: ctx.actor.personId, personId, purpose, action: "REVOKED" }),
  );
  return true;
}

/** Deja el consentimiento como lo pide `granted` (lo registra o lo revoca) sin duplicar filas. */
export async function syncConsent(
  ctx: CommandContext,
  personId: string,
  purpose: ConsentPurpose,
  granted: boolean,
  source: ConsentSource,
): Promise<void> {
  if (granted) {
    await recordConsent(ctx, personId, { purpose, source });
  } else {
    await revokeConsent(ctx, personId, purpose);
  }
}

/** Revoca todos los consentimientos vivos (anonimización). */
export async function revokeAllConsents(
  ctx: CommandContext,
  personId: string,
  now: Date,
): Promise<void> {
  await ctx.tx
    .update(consent)
    .set({ revokedAt: now })
    .where(and(eq(consent.personId, personId), isNull(consent.revokedAt)));
}
