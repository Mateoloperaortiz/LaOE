import { and, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireFound, writtenRow } from "@/db/rows";
import type { CommandContext, Executor } from "@/db/tx";
import { listActiveMemberRefs } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { assemblyRequirement, checkIn, occasion } from "../schema";
import {
  type AssemblyCompliance,
  type AssemblyRequirementView,
  type AttendedAssembly,
  assemblyCompliance,
  termAssemblyRequirement,
} from "./assembly-pure";
import type { AttendanceExtent, AttendanceList, CheckInStatus } from "./check-in-pure";
import type { OccasionRow } from "./occasion-reads";

// Asambleas (ADR-024, ADR-028, ADR-035): el requisito se deriva del término y solo los ajustes se
// guardan; el cumplimiento se calcula con los check-ins aprobados en asambleas.

type AssemblyRequirementRow = typeof assemblyRequirement.$inferSelect;

interface TermLike {
  id: string;
  requiredOrdinaryAssemblies: number;
}

/** Asambleas no canceladas del término, de la más vieja a la más reciente. */
export async function listTermAssemblies(termId: string): Promise<OccasionRow[]> {
  return getDb()
    .select()
    .from(occasion)
    .where(
      and(
        eq(occasion.termId, termId),
        eq(occasion.kind, "ASSEMBLY"),
        ne(occasion.status, "CANCELLED"),
      ),
    )
    .orderBy(occasion.startsAt);
}

function toView(
  row: AssemblyRequirementRow,
  termRequirement: AssemblyRequirementView,
): AssemblyRequirementView {
  return {
    requiredOrdinary: row.requiredOrdinary,
    requiresBoardElection: row.requiresBoardElection,
    requiresRunoff: row.requiresRunoff,
    requiredRunoffs: row.requiresRunoff ? Math.max(1, termRequirement.requiredRunoffs) : 0,
    adjusted: true,
    reason: row.adjustedReason,
  };
}

interface PersonAssemblyStatus {
  requirement: AssemblyRequirementView;
  compliance: AssemblyCompliance;
  assemblies: Array<{
    occasion: OccasionRow;
    status: CheckInStatus | null;
    attendanceExtent: AttendanceExtent | null;
    attendanceList: AttendanceList | null;
  }>;
}

/** Requisito y cumplimiento de una persona en un término, con cada asamblea y su check-in. */
export async function assemblyStatusFor(
  personId: string,
  term: TermLike,
): Promise<PersonAssemblyStatus> {
  const assemblies = await listTermAssemblies(term.id);
  const [adjustment] = await getDb()
    .select()
    .from(assemblyRequirement)
    .where(and(eq(assemblyRequirement.termId, term.id), eq(assemblyRequirement.personId, personId)))
    .limit(1);
  const termRequirement = termAssemblyRequirement(term, assemblies);
  const requirement = adjustment ? toView(adjustment, termRequirement) : termRequirement;
  const checkIns =
    assemblies.length === 0
      ? []
      : await getDb()
          .select({
            occasionId: checkIn.occasionId,
            status: checkIn.status,
            attendanceExtent: checkIn.attendanceExtent,
            attendanceList: checkIn.attendanceList,
          })
          .from(checkIn)
          .where(
            and(
              eq(checkIn.personId, personId),
              inArray(
                checkIn.occasionId,
                assemblies.map((item) => item.id),
              ),
            ),
          );
  const checkInByOccasion = new Map(checkIns.map((item) => [item.occasionId, item]));
  const attended = assemblies.flatMap((item): AttendedAssembly[] => {
    const own = checkInByOccasion.get(item.id);
    return item.assemblyKind && own ? [{ ...own, assemblyKind: item.assemblyKind }] : [];
  });
  return {
    requirement,
    compliance: assemblyCompliance(requirement, attended),
    assemblies: assemblies.map((item) => {
      const own = checkInByOccasion.get(item.id);
      return {
        occasion: item,
        status: own?.status ?? null,
        attendanceExtent: own?.attendanceExtent ?? null,
        attendanceList: own?.attendanceList ?? null,
      };
    }),
  };
}

/**
 * El ajuste del requisito de asambleas de cada persona pedida que tenga uno en el término, ya con las
 * vueltas que exige. Quien no aparece va con `termRequirement` (ADR-123). No mira si la persona es
 * miembro activo.
 */
export async function assemblyAdjustmentsFor(
  termId: string,
  personIds: readonly string[],
  termRequirement: AssemblyRequirementView,
  exec: Executor = getDb(),
): Promise<Map<string, AssemblyRequirementView>> {
  if (personIds.length === 0) {
    return new Map();
  }
  const adjustments = await exec
    .select()
    .from(assemblyRequirement)
    .where(
      and(
        eq(assemblyRequirement.termId, termId),
        inArray(assemblyRequirement.personId, [...personIds]),
      ),
    );
  return new Map(adjustments.map((row) => [row.personId, toView(row, termRequirement)]));
}

export interface AssemblyOverviewRow {
  personId: string;
  name: string;
  anonymized: boolean;
  requirement: AssemblyRequirementView;
  compliance: AssemblyCompliance;
}

/** Cumplimiento de todos los activos en el término, para GH. */
export async function assemblyOverview(term: TermLike): Promise<AssemblyOverviewRow[]> {
  const [members, assemblies, adjustments] = await Promise.all([
    listActiveMemberRefs(),
    listTermAssemblies(term.id),
    getDb().select().from(assemblyRequirement).where(eq(assemblyRequirement.termId, term.id)),
  ]);
  const termRequirement = termAssemblyRequirement(term, assemblies);
  const kindByOccasion = new Map(assemblies.map((item) => [item.id, item.assemblyKind]));
  const checkIns =
    assemblies.length === 0
      ? []
      : await getDb()
          .select({
            occasionId: checkIn.occasionId,
            personId: checkIn.personId,
            status: checkIn.status,
            attendanceExtent: checkIn.attendanceExtent,
          })
          .from(checkIn)
          .where(
            inArray(
              checkIn.occasionId,
              assemblies.map((item) => item.id),
            ),
          );
  const byPerson = new Map<string, AttendedAssembly[]>();
  for (const item of checkIns) {
    const kind = kindByOccasion.get(item.occasionId);
    if (!kind) continue;
    const list = byPerson.get(item.personId) ?? [];
    list.push({ assemblyKind: kind, status: item.status, attendanceExtent: item.attendanceExtent });
    byPerson.set(item.personId, list);
  }
  const adjustmentByPerson = new Map(adjustments.map((row) => [row.personId, row]));
  return members
    .map((member) => {
      const adjustment = adjustmentByPerson.get(member.personId);
      const requirement = adjustment ? toView(adjustment, termRequirement) : termRequirement;
      return {
        personId: member.personId,
        name: member.fullName.trim(),
        anonymized: member.anonymized,
        requirement,
        compliance: assemblyCompliance(requirement, byPerson.get(member.personId) ?? []),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export interface AdjustRequirementInput {
  termId: string;
  personId: string;
  requiredOrdinary: number;
  requiresBoardElection: boolean;
  requiresRunoff: boolean;
  reason: string;
}

/** Ajuste individual de ADMIN con motivo; una fila por persona y término. */
export async function adjustRequirement(
  ctx: CommandContext,
  input: AdjustRequirementInput,
): Promise<{ id: string }> {
  const reason = requireFound(input.reason.trim(), t("T-628"), "reason");
  if (!Number.isInteger(input.requiredOrdinary) || input.requiredOrdinary < 0) {
    throw new DomainError(t("T-260"), "requiredOrdinary");
  }
  const values = {
    termId: input.termId,
    personId: input.personId,
    requiredOrdinary: input.requiredOrdinary,
    requiresBoardElection: input.requiresBoardElection,
    requiresRunoff: input.requiresRunoff,
    adjustedReason: reason,
    adjustedById: ctx.actor.personId,
  };
  const [before] = await ctx.tx
    .select()
    .from(assemblyRequirement)
    .where(
      and(
        eq(assemblyRequirement.termId, input.termId),
        eq(assemblyRequirement.personId, input.personId),
      ),
    )
    .limit(1);
  const row = await writtenRow(
    ctx.tx
      .insert(assemblyRequirement)
      .values(values)
      .onConflictDoUpdate({
        target: [assemblyRequirement.termId, assemblyRequirement.personId],
        set: { ...values, updatedAt: new Date() },
      })
      .returning({ id: assemblyRequirement.id }),
  );
  await ctx.audit({
    action: "assembly-requirement.adjusted",
    entityType: "assembly_requirement",
    entityId: row.id,
    before: before ?? null,
    after: values,
  });
  return row;
}
