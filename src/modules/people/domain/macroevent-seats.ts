import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireFound } from "@/db/rows";
import type { CommandContext, Executor } from "@/db/tx";
import { getMacroeventEdition, isMacroeventSlug, macroeventRoleCodes } from "@/modules/events";
import { findTermContaining, getCurrentTerm, type TermRow } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { APP_TIME_ZONE, dateKeyIn } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { appointment, macroeventRole, person } from "../schema";
import { insertAppointment } from "./appointments";
import { assertNoInhabilities, type Override } from "./inhabilities";
import { lockMacroeventGovernance } from "./macroevent-lock";
import { getMembershipRef, isOperative } from "./people-reads";

/** Cargos de la mesa directiva de un macroevento (Regl. art. 42 a 44), en el orden del catálogo. */
export const MACROEVENT_ROLE_CODES = [
  "GENERAL",
  "LOGISTICA",
  "FINANZAS",
  "RELACIONES_PUBLICAS",
  "MERCADEO",
  "GESTION_HUMANA",
  "THE_GAMES",
  "CARNIVAL",
  "SEGURIDAD",
  "AGENDA_ACADEMICA",
] as const;

export const macroeventDirectorInputSchema = z.object({
  editionId: z.string().trim().min(1),
  termId: z.string().trim().min(1),
  personId: z.string().trim().min(1),
  roleCode: z.enum(MACROEVENT_ROLE_CODES),
  coDirector: z.boolean().default(false),
});

export type MacroeventDirectorInput = z.input<typeof macroeventDirectorInputSchema>;

// Mesa directiva de un macroevento.

interface MacroeventRoleRow {
  code: string;
  label: string;
  sortOrder: number;
}

export async function listMacroeventRoles(eventSlug?: string): Promise<MacroeventRoleRow[]> {
  const codes = eventSlug ? macroeventRoleCodes(eventSlug) : MACROEVENT_ROLE_CODES;
  const rows = await getDb()
    .select()
    .from(macroeventRole)
    .where(inArray(macroeventRole.code, [...codes]))
    .orderBy(asc(macroeventRole.sortOrder));
  return eventSlug ? rows.sort((a, b) => codes.indexOf(a.code) - codes.indexOf(b.code)) : rows;
}

interface MacroeventBoardRow {
  id: string;
  personId: string;
  fullName: string;
  roleCode: string;
  roleLabel: string;
  coDirector: boolean;
  termId: string;
}

/** La mesa de una edición en el orden del catálogo, el titular antes que la codirección. */
export async function listMacroeventBoard(editionId: string): Promise<MacroeventBoardRow[]> {
  const rows = await getDb()
    .select({
      id: appointment.id,
      personId: appointment.personId,
      fullName: person.fullName,
      roleCode: macroeventRole.code,
      roleLabel: macroeventRole.label,
      coDirector: appointment.coDirector,
      termId: appointment.termId,
    })
    .from(appointment)
    .innerJoin(person, eq(person.id, appointment.personId))
    .innerJoin(macroeventRole, eq(macroeventRole.code, appointment.roleCode))
    .where(eq(appointment.editionId, editionId))
    .orderBy(asc(macroeventRole.sortOrder), asc(appointment.coDirector));
  return rows.map((row) => ({ ...row, fullName: row.fullName ?? "" }));
}

/** Si la persona es titular o codirección de un cargo en la mesa de una edición. */
export async function isMacroeventDirector(
  personId: string,
  editionId: string,
  roleCode: string,
  exec: Executor = getDb(),
): Promise<boolean> {
  const [row] = await exec
    .select({ id: appointment.id })
    .from(appointment)
    .where(
      and(
        eq(appointment.personId, personId),
        eq(appointment.editionId, editionId),
        eq(appointment.roleCode, roleCode),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Las ediciones en cuya mesa la persona tiene un cargo dado. */
export async function listDirectedEditionIds(
  personId: string,
  roleCode: string,
  exec: Executor = getDb(),
): Promise<string[]> {
  const rows = await exec
    .select({ editionId: appointment.editionId })
    .from(appointment)
    .where(and(eq(appointment.personId, personId), eq(appointment.roleCode, roleCode)));
  return rows.flatMap((row) => (row.editionId ? [row.editionId] : []));
}

/**
 * El término de la mesa de una edición: el que contiene su fecha en Bogotá. Si todavía no existe no se
 * cae al vigente, donde las inhabilidades y el directorio de la edición no la verían (ADR-118).
 */
export async function requireEditionTerm(startsAt: Date): Promise<TermRow> {
  return requireFound(await findTermContaining(dateKeyIn(APP_TIME_ZONE, startsAt)), t("T-3244"));
}

/** Nombra a un miembro activo en la mesa de una edición, con un solo cargo en ella (Regl. art. 27 par. 3). */
export async function addMacroeventDirector(
  ctx: CommandContext,
  raw: MacroeventDirectorInput,
  override?: Override,
): Promise<{ id: string }> {
  const input = macroeventDirectorInputSchema.parse(raw);
  const edition = await getMacroeventEdition(input.editionId, ctx.tx);
  if (!edition || !macroeventRoleCodes(edition.eventSlug).includes(input.roleCode)) {
    throw new DomainError(t("T-2351"), "roleCode");
  }
  await lockMacroeventGovernance(ctx.tx, edition.eventId);
  const [
    holderTakenMessage,
    coDirectionTakenMessage,
    activeOnlyMessage,
    alreadyOnMacroeventBoardMessage,
  ] = tList("T-2271");
  const member = await getMembershipRef(input.personId, ctx.tx);
  if (member?.status !== "ACTIVE") {
    throw new DomainError(activeOnlyMessage);
  }
  const current = await ctx.tx
    .select({
      personId: appointment.personId,
      roleCode: appointment.roleCode,
      coDirector: appointment.coDirector,
    })
    .from(appointment)
    .where(eq(appointment.editionId, input.editionId));
  if (current.some((row) => row.personId === input.personId)) {
    throw new DomainError(alreadyOnMacroeventBoardMessage);
  }
  if (
    current.some((row) => row.roleCode === input.roleCode && row.coDirector === input.coDirector)
  ) {
    throw new DomainError(input.coDirector ? coDirectionTakenMessage : holderTakenMessage);
  }
  await assertNoInhabilities(ctx, {
    personId: input.personId,
    termId: input.termId,
    replacing: [{ kind: "MACROEVENT", scopeId: input.editionId }],
    wanted: [
      {
        kind: "MACROEVENT",
        scopeId: input.editionId,
        roleCode: input.roleCode,
        coDirector: input.coDirector,
      },
    ],
    override,
  });
  return insertAppointment(
    ctx,
    { personId: input.personId, kind: "MACROEVENT_DIRECTOR", termId: input.termId },
    { editionId: input.editionId, roleCode: input.roleCode, coDirector: input.coDirector },
  );
}

/** Cargos de macroevento vivos de varias personas en un término (para inhabilidades y elegibilidad). */
export async function listMacroeventDirectorsForTerm(
  termId: string,
  personIds: readonly string[],
): Promise<Array<{ personId: string; editionId: string; roleCode: string; coDirector: boolean }>> {
  if (personIds.length === 0) {
    return [];
  }
  const rows = await getDb()
    .select({
      personId: appointment.personId,
      editionId: appointment.editionId,
      roleCode: appointment.roleCode,
      coDirector: appointment.coDirector,
    })
    .from(appointment)
    .where(
      and(
        eq(appointment.termId, termId),
        eq(appointment.kind, "MACROEVENT_DIRECTOR"),
        inArray(appointment.personId, [...personIds]),
      ),
    );
  return rows.flatMap((row) =>
    row.editionId && row.roleCode
      ? [{ ...row, editionId: row.editionId, roleCode: row.roleCode }]
      : [],
  );
}

/** Los cargos de la persona en mesas de macroevento, para su empalme (ADR-197). */
export async function listMyMacroeventSeats(
  personId: string,
  termId?: string,
  exec: Executor = getDb(),
): Promise<Array<{ editionId: string; roleCode: string; roleLabel: string }>> {
  const rows = await exec
    .selectDistinct({
      editionId: appointment.editionId,
      roleCode: macroeventRole.code,
      roleLabel: macroeventRole.label,
    })
    .from(appointment)
    .innerJoin(macroeventRole, eq(macroeventRole.code, appointment.roleCode))
    .where(
      and(
        eq(appointment.personId, personId),
        eq(appointment.kind, "MACROEVENT_DIRECTOR"),
        termId ? eq(appointment.termId, termId) : undefined,
      ),
    );
  return rows.flatMap((row) => (row.editionId ? [{ ...row, editionId: row.editionId }] : []));
}

// ADR-223. El cargo vigente habilita solo su área y su edición. Nunca se hereda de ADMIN.
export async function myEditionOffices(
  personId: string,
  exec: Executor = getDb(),
  now = new Date(),
) {
  const term = await getCurrentTerm(now, exec);
  if (!term) return [];
  if (!(await isOperative(personId, exec))) return [];
  return (await listMyMacroeventSeats(personId, term.id, exec)).filter(
    (row) => row.roleCode === "FINANZAS" || row.roleCode === "MERCADEO",
  );
}

export async function requireEditionOfficer(
  personId: string | null,
  editionId: string,
  role: "FINANZAS" | "MERCADEO",
  exec: Executor = getDb(),
  now = new Date(),
): Promise<void> {
  const offices = personId ? await myEditionOffices(personId, exec, now) : [];
  const holdsOffice = offices.some((row) => row.editionId === editionId && row.roleCode === role);
  const edition = holdsOffice ? await getMacroeventEdition(editionId, exec) : null;
  if (!edition || !isMacroeventSlug(edition.eventSlug)) {
    throw new DomainError(t("T-032"));
  }
}
