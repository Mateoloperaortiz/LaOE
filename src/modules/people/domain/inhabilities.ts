import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { CommandContext, Executor } from "@/db/tx";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  appointment,
  candidacyApproval,
  committeeRole,
  committeeRoleAssignment,
  membership,
  membershipTerm,
} from "../schema";
import {
  type HeldRole,
  INHABILITY_CODES,
  type InhabilityCode,
  inhabilities,
  inhabilityLabels,
} from "./inhabilities-pure";
import { savedCondition } from "./leave-condition";
import { isNewForLeadershipInTerm } from "./new-member-pure";
import { sanctionStateFor } from "./sanctions";

// Inhabilidades y topes al nombrar cargos (ADR-060 regla 11): las guardas releen los datos en la
// transacción; ADMIN puede forzarlas con motivo y queda auditado. `people` no conoce `Permission`: el
// motivo de excepción solo llega desde caminos de ADMIN (Persona 360, mesa de macroevento, roster).

/** Los seis cargos de la Junta Directiva (Est. art. 21); GH no es junta. */
export const BOARD_KINDS = [
  "PRESIDENT",
  "VP_GH",
  "VP_PUBLIC_RELATIONS",
  "VP_ADMIN",
  "VP_FINANCE",
  "VP_COMMUNICATIONS",
] as const;

export interface Override {
  reason: string;
}

export interface LeadershipContext {
  existing: HeldRole[];
  hasBoardAppointment: boolean;
  isNew: boolean;
  officeBan: boolean;
}

/** Cargos directivos vivos, junta, condición de nuevo e inhabilidad de la persona en el término. */
export async function leadershipContext(
  exec: Executor,
  personId: string,
  termId: string,
  now = new Date(),
): Promise<LeadershipContext> {
  // En serie: `exec` puede ser una transacción, que es una sola conexión, y pg no admite consultas
  // simultáneas sobre ella (ADR-079 regla 10).
  const committeeRoles = await exec
    .select({
      committeeId: committeeRoleAssignment.committeeId,
      roleCode: committeeRoleAssignment.roleCode,
      coDirector: committeeRoleAssignment.coDirector,
    })
    .from(committeeRoleAssignment)
    .innerJoin(committeeRole, eq(committeeRole.code, committeeRoleAssignment.roleCode))
    .where(
      and(
        eq(committeeRoleAssignment.personId, personId),
        eq(committeeRoleAssignment.termId, termId),
        isNull(committeeRoleAssignment.endedAt),
        eq(committeeRole.isLeadership, true),
      ),
    );
  const appointments = await exec
    .select({
      kind: appointment.kind,
      editionId: appointment.editionId,
      roleCode: appointment.roleCode,
      coDirector: appointment.coDirector,
    })
    .from(appointment)
    .where(and(eq(appointment.personId, personId), eq(appointment.termId, termId)));
  const isNew = await isNewForLeadership(exec, personId, termId);
  const sanctions = await sanctionStateFor(personId, now, exec);

  const existing: HeldRole[] = [
    ...committeeRoles.map((row) => ({
      kind: "COMMITTEE" as const,
      scopeId: row.committeeId,
      roleCode: row.roleCode,
      coDirector: row.coDirector,
    })),
    ...appointments.flatMap((row) =>
      row.kind === "MACROEVENT_DIRECTOR" && row.editionId && row.roleCode
        ? [
            {
              kind: "MACROEVENT" as const,
              scopeId: row.editionId,
              roleCode: row.roleCode,
              coDirector: row.coDirector,
            },
          ]
        : [],
    ),
  ];
  return {
    existing,
    hasBoardAppointment: appointments.some((row) =>
      (BOARD_KINDS as readonly string[]).includes(row.kind),
    ),
    isNew,
    officeBan: sanctions.officeBan,
  };
}

/**
 * Nuevo para un cargo de mesa: ingresó en el término o retoma como nuevo. «Reportar como activo» no lo
 * exime del aval de postulación (ADR-209); para la permanencia sí sigue valiendo.
 */
export async function isNewForLeadership(exec: Executor, personId: string, termId: string) {
  const [facts] = await exec
    .select({
      firstTermId: membership.firstTermId,
      resumedNew: membershipTerm.resumedNew,
    })
    .from(membership)
    .leftJoin(
      membershipTerm,
      and(
        eq(membershipTerm.personId, membership.personId),
        eq(membershipTerm.termId, termId),
        isNull(membershipTerm.committeeId),
      ),
    )
    .where(eq(membership.personId, personId));
  return isNewForLeadershipInTerm(
    { firstTermId: facts?.firstTermId ?? null, resumedNew: facts?.resumedNew ?? false },
    termId,
  );
}

/**
 * La condición de nuevo para un cargo de mesa con la que queda la persona si vuelve a activo en el
 * término, sin mirar «reportar como activo» (ADR-209). Quien vuelve de licencia, directo o pasando por
 * honorario, retoma la condición guardada al salir (ADR-060 regla 10):
 * si salió en su primer semestre, vuelve como nuevo. El regreso la escribe en el término vigente, salvo
 * que el término ya tenga su propia decisión general. La vista previa del roster lo lee aquí para ver
 * lo mismo que después comprueba la aplicación.
 */
export async function isNewAfterReturn(
  exec: Executor,
  personId: string,
  termId: string,
  now = new Date(),
): Promise<boolean> {
  const [current] = await exec.select().from(membership).where(eq(membership.personId, personId));
  if (!current || (current.status !== "ON_LEAVE" && current.leaveCondition === null))
    return isNewForLeadership(exec, personId, termId);
  const term = await getCurrentTerm(now, exec);
  const [decided] = await exec
    .select({ id: membershipTerm.id })
    .from(membershipTerm)
    .where(
      and(
        eq(membershipTerm.personId, personId),
        eq(membershipTerm.termId, termId),
        isNull(membershipTerm.committeeId),
      ),
    );
  if (term?.id !== termId || decided) return isNewForLeadership(exec, personId, termId);
  const general = (await savedCondition(exec, current)).find((row) => row.committeeId === null);
  return isNewForLeadershipInTerm(
    { firstTermId: current.firstTermId, resumedNew: general?.resumedNew ?? false },
    termId,
  );
}

/** Solo un nombramiento nuevo necesita aval. Editar el roster conserva los cargos anteriores a A3. */
export async function lacksCandidacyApproval(
  exec: Executor,
  personId: string,
  termId: string,
  wanted: readonly HeldRole[],
  held: readonly HeldRole[],
): Promise<boolean> {
  const needed = wanted.filter(
    (role) =>
      role.kind === "COMMITTEE" &&
      !held.some(
        (existing) =>
          existing.kind === "COMMITTEE" &&
          existing.scopeId === role.scopeId &&
          existing.roleCode === role.roleCode,
      ),
  );
  if (needed.length === 0) return false;
  const approvals = await exec
    .select({ committeeId: candidacyApproval.committeeId, roleCode: candidacyApproval.roleCode })
    .from(candidacyApproval)
    .where(
      and(
        eq(candidacyApproval.personId, personId),
        eq(candidacyApproval.termId, termId),
        eq(candidacyApproval.status, "APPROVED"),
      ),
    );
  return needed.some(
    (role) =>
      !approvals.some(
        (approval) => approval.committeeId === role.scopeId && approval.roleCode === role.roleCode,
      ),
  );
}

export interface InhabilityCheck {
  personId: string;
  termId: string;
  /** Ámbitos cuyos cargos vivos se reemplazan (no cuentan como existentes). */
  replacing: readonly Pick<HeldRole, "kind" | "scopeId">[];
  /** Si se reemplazan todos los cargos de comité (Persona 360 y roster), solo quedan los de macroevento. */
  replacingAllCommittees?: boolean;
  wanted: readonly HeldRole[];
  wantsBoard?: boolean;
  override?: Override | undefined;
  now?: Date;
}

/**
 * Lanza T-2282 si hay inhabilidad; con motivo de excepción la audita y devuelve los códigos forzados.
 * Vacío si no hay nada que impida el nombramiento.
 */
export async function assertNoInhabilities(
  ctx: CommandContext,
  check: InhabilityCheck,
): Promise<InhabilityCode[]> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`leadership:${check.personId}`}, 0))`,
  );
  const context = await leadershipContext(ctx.tx, check.personId, check.termId, check.now);
  const existing = context.existing.filter(
    (role) =>
      !(check.replacingAllCommittees && role.kind === "COMMITTEE") &&
      !check.replacing.some((scope) => scope.kind === role.kind && scope.scopeId === role.scopeId),
  );
  const codes = inhabilities({
    existing,
    wanted: check.wanted,
    wantsBoard: check.wantsBoard ?? false,
    hasBoardAppointment: context.hasBoardAppointment,
    isNew:
      context.isNew &&
      (await lacksCandidacyApproval(
        ctx.tx,
        check.personId,
        check.termId,
        check.wanted,
        context.existing,
      )),
    officeBan: context.officeBan,
  });
  if (codes.length === 0) {
    return [];
  }
  const reason = check.override?.reason.trim();
  if (reason && !codes.includes("NEW_MEMBER")) {
    await ctx.audit({
      action: "inhabilities.overridden",
      entityType: "person",
      entityId: check.personId,
      after: { termId: check.termId, wanted: [...check.wanted], codes, reason },
    });
    return codes;
  }
  throw new DomainError(
    t("T-2282", {
      motivos: inhabilityLabels(codes, tLabels("T-2281", INHABILITY_CODES)).join("; "),
    }),
    "roles",
  );
}

/** Cargos de comité de una lista como `HeldRole`, solo los de dirección del catálogo. */
export async function leadershipRolesOf(
  exec: Executor,
  committeeId: string,
  roles: ReadonlyArray<{ roleCode: string; coDirector?: boolean | undefined }>,
): Promise<HeldRole[]> {
  const codes = [...new Set(roles.map((role) => role.roleCode))];
  if (codes.length === 0) {
    return [];
  }
  const leadership = await exec
    .select({ code: committeeRole.code })
    .from(committeeRole)
    .where(and(inArray(committeeRole.code, codes), eq(committeeRole.isLeadership, true)));
  const set = new Set(leadership.map((row) => row.code));
  return roles
    .filter((role) => set.has(role.roleCode))
    .map((role) => ({
      kind: "COMMITTEE" as const,
      scopeId: committeeId,
      roleCode: role.roleCode,
      coDirector: role.coDirector ?? false,
    }));
}
