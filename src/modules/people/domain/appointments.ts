import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { appointmentChanged } from "@/domain-events/people";
import { editionLabel, getMacroeventEdition, listEditionRefs } from "@/modules/events";
import { listAllTerms } from "@/modules/terms";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { scopeId } from "@/shared/lib/scope-id";
import { appointment, committee, macroeventRole } from "../schema";
import { APPOINTMENT_KINDS, type AppointmentKind } from "./appointment-kinds";
import { isBoardSeat } from "./board-seats";
import { assertNoInhabilities, type Override } from "./inhabilities";
import { lockMacroeventGovernance } from "./macroevent-lock";
import { lockMembershipCycles } from "./wallet-member";

// Cargos de junta y de GH (ADR-034): visibles, con historia por término; no otorgan permisos. Y los de
// la mesa directiva de un macroevento (ADR-060), que se nombran desde la edición.

/** Los que se nombran desde la Persona 360; el de macroevento sale de la edición. */
export const BOARD_APPOINTMENT_KINDS: readonly AppointmentKind[] = APPOINTMENT_KINDS.filter(
  (kind) => kind !== "MACROEVENT_DIRECTOR",
);

export const appointmentInputSchema = z
  .object({
    kind: z.enum(APPOINTMENT_KINDS).exclude(["MACROEVENT_DIRECTOR"]),
    termId: z.string().trim().min(1),
    committeeId: z.string().trim().min(1).optional(),
    title: z.string().trim().max(80).optional(),
  })
  .refine((input) => input.kind !== "OTHER" || (input.title ?? "").length > 0, {
    path: ["title"],
    message: t("T-260"),
  });

export type AppointmentInput = z.infer<typeof appointmentInputSchema>;

export interface AppointmentLabelInput {
  kind: AppointmentKind;
  title: string | null;
  roleLabel?: string | null;
  editionLabel?: string | null;
  coDirector?: boolean;
}

/**
 * Etiqueta de un cargo: la de T-444 por tipo; el título si es "Otro"; y para un cargo de macroevento
 * "{cargo} · {edición}" (T-2268) o "{cargo} (codirección) · {edición}" (T-2269).
 */
export function appointmentLabel(item: AppointmentLabelInput): string {
  const label = tLabels("T-444", APPOINTMENT_KINDS)[item.kind] ?? item.kind;
  if (item.kind === "MACROEVENT_DIRECTOR" && item.roleLabel) {
    return t(item.coDirector ? "T-2269" : "T-2268", {
      cargo: item.roleLabel,
      edición: item.editionLabel ?? "",
    });
  }
  return item.kind === "OTHER" && item.title ? item.title : label;
}

export interface AppointmentView {
  id: string;
  kind: AppointmentKind;
  title: string | null;
  termId: string;
  termCode: string;
  committeeId: string | null;
  committeeName: string | null;
  editionId: string | null;
  editionLabel: string | null;
  roleCode: string | null;
  roleLabel: string | null;
  coDirector: boolean;
  createdAt: Date;
}

/** Los cargos con el nombre de su edición, si son de un macroevento. */
export async function withEditionLabels<Row extends { editionId: string | null }>(
  rows: readonly Row[],
): Promise<Array<Row & { editionLabel: string | null }>> {
  const editions = await listEditionRefs(rows.map((row) => row.editionId));
  return rows.map((row) => {
    const edition = editions.get(row.editionId ?? "");
    return { ...row, editionLabel: edition ? editionLabel(edition) : null };
  });
}

/** De un cargo, solo lo que su etiqueta lee. */
export function appointmentLabelInput(
  item: Required<AppointmentLabelInput>,
): Required<AppointmentLabelInput> {
  const { kind, title, roleLabel, editionLabel, coDirector } = item;
  return { kind, title, roleLabel, editionLabel, coDirector };
}

export async function listAppointments(personId: string): Promise<AppointmentView[]> {
  const [rows, terms] = await Promise.all([
    getDb()
      .select({
        id: appointment.id,
        kind: appointment.kind,
        title: appointment.title,
        termId: appointment.termId,
        committeeId: appointment.committeeId,
        committeeName: committee.name,
        editionId: appointment.editionId,
        roleCode: appointment.roleCode,
        roleLabel: macroeventRole.label,
        coDirector: appointment.coDirector,
        createdAt: appointment.createdAt,
      })
      .from(appointment)
      .leftJoin(committee, eq(committee.id, appointment.committeeId))
      .leftJoin(macroeventRole, eq(macroeventRole.code, appointment.roleCode))
      .where(eq(appointment.personId, personId)),
    listAllTerms(),
  ]);
  const termById = new Map(terms.map((term) => [term.id, term]));
  return (await withEditionLabels(rows))
    .map((row) => ({ ...row, termCode: termById.get(row.termId)?.code ?? "" }))
    .sort(
      (a, b) =>
        (termById.get(b.termId)?.startsOn ?? "").localeCompare(
          termById.get(a.termId)?.startsOn ?? "",
        ) || a.kind.localeCompare(b.kind),
    );
}

export async function insertAppointment(
  ctx: CommandContext,
  values: typeof appointment.$inferInsert,
  seat?: { editionId: string; roleCode: string; coDirector: boolean },
): Promise<{ id: string }> {
  const row = await writtenRow(
    ctx.tx
      .insert(appointment)
      .values({ ...values, ...seat })
      .returning({ id: appointment.id }),
  );
  await ctx.audit({
    action: "appointment.added",
    entityType: "appointment",
    entityId: row.id,
    after: { ...values, ...seat },
  });
  await ctx.emit(
    eventOf(appointmentChanged, {
      actorId: ctx.actor.personId,
      personId: values.personId,
      action: "ADDED",
      kind: values.kind,
      termId: values.termId,
      ...seat,
    }),
  );
  return row;
}

export async function addAppointment(
  ctx: CommandContext,
  personId: string,
  input: AppointmentInput,
  override?: Override,
): Promise<{ id: string }> {
  // Junta y mesa de un comité no conviven (Regl. art. 11; ADR-060).
  if (isBoardSeat(input.kind)) {
    await assertNoInhabilities(ctx, {
      personId,
      termId: input.termId,
      replacing: [],
      wanted: [],
      wantsBoard: true,
      override,
    });
  }
  return insertAppointment(ctx, {
    personId,
    kind: input.kind,
    termId: input.termId,
    committeeId: input.committeeId ?? null,
    title: input.title ?? null,
  });
}

/**
 * De quién es el cargo que se quita: la persona de la ficha o la edición de la mesa del macroevento
 * (ADR-122). Es uno de los dos, nunca los dos ni ninguno.
 */
export type AppointmentOwner = { personId: string } | { editionId: string };

/** Falla cerrado: un dueño que no se reconoce no es dueño de ningún cargo. */
function ownsAppointment(
  row: { personId: string; editionId: string | null },
  owner: AppointmentOwner,
): boolean {
  const personId = scopeId(owner, "personId");
  const editionId = scopeId(owner, "editionId");
  // Es uno de los dos: quien declara también el otro, con el valor que sea, no es dueño.
  const declared = owner as { personId?: unknown; editionId?: unknown } | null | undefined;
  if (personId !== null && declared?.editionId === undefined) {
    return row.personId === personId;
  }
  if (editionId !== null && declared?.personId === undefined) {
    return row.editionId === editionId;
  }
  return false;
}

/**
 * Quita un cargo desde la página de su dueño, que es obligatorio: el cargo de otra persona, o el
 * que no es de esa mesa, responde como uno que no existe.
 */
export async function removeAppointment(
  ctx: CommandContext,
  id: string,
  owner: AppointmentOwner,
): Promise<void> {
  // La lectura preliminar solo identifica a la persona y la mesa; no toma filas antes de los candados.
  const [reference] = await ctx.tx
    .select({ personId: appointment.personId, editionId: appointment.editionId })
    .from(appointment)
    .where(eq(appointment.id, id));
  if (!reference || !ownsAppointment(reference, owner)) throw new DomainError(t("T-032"));
  if (reference.editionId) {
    const edition = await getMacroeventEdition(reference.editionId, ctx.tx);
    if (edition) await lockMacroeventGovernance(ctx.tx, edition.eventId);
  }
  // Quien reserva u opera bajo ese cargo termina primero (ADR-150); después se relee el dueño bajo la barrera.
  await lockMembershipCycles(ctx.tx, [reference.personId, ctx.actor.personId]);
  const [row] = await ctx.tx.select().from(appointment).where(eq(appointment.id, id)).for("update");
  if (!row || !ownsAppointment(row, owner)) throw new DomainError(t("T-032"));
  await ctx.tx.delete(appointment).where(eq(appointment.id, id));
  await ctx.audit({
    action: "appointment.removed",
    entityType: "appointment",
    entityId: id,
    before: row,
  });
  await ctx.emit(
    eventOf(appointmentChanged, {
      actorId: ctx.actor.personId,
      personId: row.personId,
      action: "REMOVED",
      kind: row.kind,
      termId: row.termId,
      editionId: row.editionId,
    }),
  );
}
