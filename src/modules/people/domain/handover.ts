import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { getCurrentTerm, listAllTerms, nextTermCode } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { committeeRole, committeeRoleAssignment, handoverDoc } from "../schema";
import { listCommitteesByIds } from "./committees";
import { getPeopleByIds } from "./people-reads";

// El empalme entre semestres (ADR-172): un documento por comité y cargo. Lo edita y lo verifica quien
// tiene ese cargo en el semestre actual; lo lee también quien lo va a tener en el siguiente.

const HANDOVER_BODY_MAX = 20_000;

interface HandoverDocView {
  committeeId: string;
  committeeName: string;
  roleCode: string;
  roleLabel: string;
  body: string;
  updatedAt: Date | null;
  verifiedAt: Date | null;
  verifiedByName: string | null;
  /** Si la persona lo edita: tiene el cargo en el semestre actual. */
  canEdit: boolean;
}

type HandoverRole = { committeeId: string; roleCode: string; current: boolean };

/** Los cargos vivos de la persona en el semestre actual y en el siguiente. */
async function handoverRolesOf(personId: string): Promise<HandoverRole[]> {
  const [current, terms] = await Promise.all([getCurrentTerm(), listAllTerms()]);
  if (!current) return [];
  const next = terms.find((term) => term.code === nextTermCode(current.code));
  const termIds = [current.id, ...(next ? [next.id] : [])];
  const rows = await getDb()
    .select({
      committeeId: committeeRoleAssignment.committeeId,
      roleCode: committeeRoleAssignment.roleCode,
      termId: committeeRoleAssignment.termId,
    })
    .from(committeeRoleAssignment)
    .where(
      and(
        eq(committeeRoleAssignment.personId, personId),
        inArray(committeeRoleAssignment.termId, termIds),
        isNull(committeeRoleAssignment.endedAt),
      ),
    );
  const handoverRoles = new Map<string, HandoverRole>();
  for (const row of rows) {
    const key = `${row.committeeId}:${row.roleCode}`;
    handoverRoles.set(key, {
      committeeId: row.committeeId,
      roleCode: row.roleCode,
      current: row.termId === current.id || handoverRoles.get(key)?.current === true,
    });
  }
  return [...handoverRoles.values()];
}

/** Los documentos de empalme de los cargos que la persona tiene o va a tener. */
export async function listHandoverDocsFor(personId: string): Promise<HandoverDocView[]> {
  const handoverRoles = await handoverRolesOf(personId);
  if (handoverRoles.length === 0) return [];
  const committeeIds = [...new Set(handoverRoles.map((role) => role.committeeId))];
  const [docs, committees, roles] = await Promise.all([
    getDb().select().from(handoverDoc).where(inArray(handoverDoc.committeeId, committeeIds)),
    listCommitteesByIds(committeeIds),
    getDb().select({ code: committeeRole.code, label: committeeRole.label }).from(committeeRole),
  ]);
  const verifiers = await getPeopleByIds(docs.map((doc) => doc.verifiedById));
  const committeeName = new Map(committees.map((row) => [row.id, row.name]));
  const roleLabel = new Map(roles.map((row) => [row.code, row.label]));
  return handoverRoles
    .map((role) => {
      const doc = docs.find(
        (row) => row.committeeId === role.committeeId && row.roleCode === role.roleCode,
      );
      return {
        committeeId: role.committeeId,
        committeeName: committeeName.get(role.committeeId) ?? "",
        roleCode: role.roleCode,
        roleLabel: roleLabel.get(role.roleCode) ?? role.roleCode,
        body: doc?.body ?? "",
        updatedAt: doc?.updatedAt ?? null,
        verifiedAt: doc?.verifiedAt ?? null,
        verifiedByName: verifiers.get(doc?.verifiedById ?? "")?.fullName.trim() ?? null,
        canEdit: role.current,
      };
    })
    .sort((a, b) => a.committeeName.localeCompare(b.committeeName, "es"));
}

type HandoverKey = { committeeId: string; roleCode: string };

/** Quien pide, que tiene que tener ese cargo en el semestre actual. */
async function requireHolder(ctx: CommandContext, key: HandoverKey): Promise<string> {
  const personId = ctx.actor.personId;
  if (!personId) throw new DomainError(t("T-032"));
  const holds = (await handoverRolesOf(personId)).some(
    (role) =>
      role.current && role.committeeId === key.committeeId && role.roleCode === key.roleCode,
  );
  if (!holds) throw new DomainError(t("T-4956"));
  return personId;
}

async function saveHandover(
  ctx: CommandContext,
  input: HandoverKey & { body: string },
): Promise<void> {
  const personId = await requireHolder(ctx, input);
  const body = input.body.trim();
  if (body.length > HANDOVER_BODY_MAX) {
    throw new DomainError(t("T-4957", { n: HANDOVER_BODY_MAX }), "body");
  }
  await ctx.tx
    .insert(handoverDoc)
    .values({
      committeeId: input.committeeId,
      roleCode: input.roleCode,
      body,
      updatedById: personId,
    })
    .onConflictDoUpdate({
      target: [handoverDoc.committeeId, handoverDoc.roleCode],
      // Editar deja el documento sin verificar.
      set: {
        body,
        updatedById: personId,
        updatedAt: new Date(),
        verifiedAt: null,
        verifiedById: null,
      },
    });
  await ctx.audit({
    action: "handover-doc.saved",
    entityType: "handover_doc",
    entityId: `${input.committeeId}:${input.roleCode}`,
    after: { length: body.length },
  });
}

async function verifyHandover(ctx: CommandContext, input: HandoverKey): Promise<void> {
  const personId = await requireHolder(ctx, input);
  await requireRow(
    ctx.tx
      .update(handoverDoc)
      .set({ verifiedAt: new Date(), verifiedById: personId })
      .where(
        and(
          eq(handoverDoc.committeeId, input.committeeId),
          eq(handoverDoc.roleCode, input.roleCode),
        ),
      )
      .returning({ id: handoverDoc.id }),
    t("T-4958"),
  );
  await ctx.audit({
    action: "handover-doc.verified",
    entityType: "handover_doc",
    entityId: `${input.committeeId}:${input.roleCode}`,
  });
}

export function saveHandoverAs(actor: Actor, input: HandoverKey & { body: string }): Promise<void> {
  return runCommand(actor, (ctx) => saveHandover(ctx, input));
}

export function verifyHandoverAs(actor: Actor, input: HandoverKey): Promise<void> {
  return runCommand(actor, (ctx) => verifyHandover(ctx, input));
}

interface CommitteeHandoverStatus {
  roleCode: string;
  roleLabel: string;
  hasDoc: boolean;
  verifiedAt: Date | null;
}

/** El estado de los documentos de un comité, para su pantalla en la Operación. */
export async function listCommitteeHandover(
  committeeId: string,
): Promise<CommitteeHandoverStatus[]> {
  const rows = await getDb()
    .select({
      roleCode: handoverDoc.roleCode,
      roleLabel: committeeRole.label,
      body: handoverDoc.body,
      verifiedAt: handoverDoc.verifiedAt,
    })
    .from(handoverDoc)
    .innerJoin(committeeRole, eq(committeeRole.code, handoverDoc.roleCode))
    .where(eq(handoverDoc.committeeId, committeeId));
  return rows.map((row) => ({
    roleCode: row.roleCode,
    roleLabel: row.roleLabel,
    hasDoc: row.body.length > 0,
    verifiedAt: row.verifiedAt,
  }));
}
