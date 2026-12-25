import { isDeepStrictEqual } from "node:util";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { boardApprovalStatus } from "@/db/enums";
import { type Actor, type Executor, enqueueEvent, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { contractUploadExpires } from "@/domain-events/finance";
import { listEditionRefs } from "@/modules/events";
import {
  type BoardDecision,
  currentSeatAuthority,
  getPeopleByIds,
  listCommitteesByIds,
  notifyApproval,
  readBoardDecision,
  requireEditionOfficer,
  seatDeciders,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import {
  archiveReviewFile,
  ownsReviewUpload,
  REVIEW_FILE_MAX_BYTES,
  reviewFile,
  reviewId,
  reviewUpload,
  signReviewUpload,
  submittedReviewFile,
} from "@/shared/adapters/review-file";
import { deleteObject, presignRead } from "@/shared/adapters/storage";
import { t, tLabels, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { CONTRACT_FILE_SLOTS, type ContractFileSlot, financeContract } from "../schema";
import { committeeFinanceUrl } from "./committees";

export const CONTRACT_FILE_MAX_BYTES = REVIEW_FILE_MAX_BYTES;
const storedFiles = z.object({ contract: reviewFile, legal: reviewFile, coordinator: reviewFile });
export const contractUploadSchema = reviewUpload.extend({ slot: z.enum(CONTRACT_FILE_SLOTS) });
export const contractRequestSchema = z.object({
  id: reviewId,
  title: z.string().trim().min(2).max(200),
  supplier: z.string().trim().min(1).max(200),
  amount: z.coerce.number().positive().max(9_999_999_999.99).multipleOf(0.01),
  files: z.object({
    contract: submittedReviewFile,
    legal: submittedReviewFile,
    coordinator: submittedReviewFile,
  }),
});
type ContractRequest = z.output<typeof contractRequestSchema>;
type Contract = typeof financeContract.$inferSelect;

// No se aceptan campos de ámbito dentro del contrato. La ruta resuelve uno y solo uno.
type Scope =
  | { committeeId: string; editionId?: never }
  | { editionId: string; committeeId?: never };

function checkScope(scope: Scope) {
  if (
    !scope ||
    (!scope.committeeId && !scope.editionId) ||
    (scope.committeeId !== undefined && scope.editionId !== undefined)
  )
    throw new DomainError(t("T-032"));
}
const sourcePrefix = (
  owner: string,
  scope: Scope,
  id: string,
  slot: ContractFileSlot,
  hash: string,
) =>
  `contracts/incoming/${scope.editionId ? `editions/${scope.editionId}` : scope.committeeId}/${owner}/${id}/${slot}/${hash}`;
const filedKey = (id: string, slot: ContractFileSlot, hash: string) =>
  `contracts/files/${id}/${slot}/${hash}`;

export async function prepareContractUpload(
  owner: string,
  scope: Scope,
  raw: z.input<typeof contractUploadSchema>,
) {
  checkScope(scope);
  if (scope.editionId) await requireEditionOfficer(owner, scope.editionId, "FINANZAS");
  const { id, slot, digest: hash, byteSize } = contractUploadSchema.parse(raw);
  const signed = await signReviewUpload(sourcePrefix(owner, scope, id, slot, hash), byteSize);
  const key = signed.key;
  await enqueueEvent(
    getDb(),
    eventOf(contractUploadExpires, { key }),
    new Date(Date.now() + 86_400_000),
  );
  return signed;
}

/** Los tres archivos son subidas de esa persona para ese expediente; los de una edición, en PDF. */
function assertOwnUploads(owner: string, scope: Scope, input: ContractRequest): void {
  for (const slot of CONTRACT_FILE_SLOTS) {
    const attachment = input.files[slot];
    if (scope.editionId && !/\.pdf$/i.test(attachment.name)) throw new DomainError(t("T-5973"));
    const prefix = sourcePrefix(owner, scope, input.id, slot, attachment.digest);
    if (!ownsReviewUpload(prefix, attachment.key)) throw new DomainError(t("T-5174"));
  }
}

function sameContract(
  existing: Contract,
  values: Pick<
    Contract,
    "committeeId" | "editionId" | "requestedById" | "title" | "supplier" | "amount" | "files"
  >,
): boolean {
  return (
    existing.committeeId === values.committeeId &&
    existing.editionId === values.editionId &&
    existing.requestedById === values.requestedById &&
    existing.title === values.title &&
    existing.supplier === values.supplier &&
    existing.amount === values.amount &&
    isDeepStrictEqual(existing.files, values.files)
  );
}

export async function requestContractAs(
  actor: Actor,
  raw: z.input<typeof contractRequestSchema>,
  scope: Scope,
  now = new Date(),
) {
  const owner = actor.personId;
  checkScope(scope);
  if (!owner) throw new DomainError(t("T-032"));
  const input = contractRequestSchema.parse(raw);
  const files = storedFiles.parse(input.files);
  assertOwnUploads(owner, scope, input);
  const values = {
    ...input,
    committeeId: scope.committeeId ?? null,
    editionId: scope.editionId ?? null,
    files,
    requestedById: owner,
    requestedAt: now,
  };
  const archived: string[] = [];
  const result = await runCommand(actor, async (ctx) => {
    await lockContract(ctx.tx, input.id);
    if (scope.editionId)
      await requireEditionOfficer(owner, scope.editionId, "FINANZAS", ctx.tx, now);
    const [existing] = await ctx.tx
      .select()
      .from(financeContract)
      .where(eq(financeContract.id, input.id));
    if (existing) {
      if (!sameContract(existing, values)) throw new DomainError(t("T-5169"));
      return { id: existing.id };
    }
    for (const slot of CONTRACT_FILE_SLOTS) {
      const { key, digest: hash } = input.files[slot];
      const stored = filedKey(input.id, slot, hash);
      archived.push(stored);
      await archiveReviewFile(
        key,
        stored,
        hash,
        scope.editionId ? t("T-5973") : t("T-5174"),
        scope.editionId ? "pdf" : undefined,
      );
    }
    await ctx.tx.insert(financeContract).values(values);
    await ctx.audit({
      action: "contract.requested",
      entityType: "finance_contract",
      entityId: input.id,
      after: values,
    });
    const term = await getCurrentTerm(now, ctx.tx);
    if (term) {
      const recipients = new Set([
        ...(await seatDeciders("VP_FINANCE", term.id, ctx.tx)),
        ...(await seatDeciders("PRESIDENT", term.id, ctx.tx)),
      ]);
      await notifyApproval(ctx, [...recipients], {
        title: tList("T-5175")[0],
        body: input.title,
        url: `/admin/avales?contrato=${input.id}`,
        dedupeKey: `contrato-pedido:${input.id}`,
      });
    }
    return { id: input.id };
  }).catch(async (error: unknown) => {
    // La copia se archiva antes del cierre. Si la transacción falla, también al confirmarse, se borra.
    if (archived.length) await discardArchived(input.id, archived).catch(() => undefined);
    throw error;
  });
  await Promise.allSettled(CONTRACT_FILE_SLOTS.map((slot) => deleteObject(input.files[slot].key)));
  return result;
}

/** Serializa los envíos de un mismo expediente, que archivan en las mismas claves. */
function lockContract(exec: Executor, id: string) {
  return exec.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`contract:${id}`}, 0))`);
}

/**
 * Borra las copias de un envío que no se confirmó, con el candado del expediente, salvo que otro envío
 * del mismo id, que archiva en las mismas claves, ya haya dejado la fila.
 */
async function discardArchived(id: string, keys: readonly string[]) {
  await getDb().transaction(async (tx) => {
    await lockContract(tx, id);
    const [row] = await tx
      .select({ id: financeContract.id })
      .from(financeContract)
      .where(eq(financeContract.id, id));
    if (!row) await Promise.allSettled(keys.map(deleteObject));
  });
}

type ContractFilter =
  | { committeeId: string }
  | { pendingOnly: boolean }
  | { editionId: string; personId: string };

function matching(filter: ContractFilter) {
  if ("editionId" in filter) return eq(financeContract.editionId, filter.editionId);
  if ("committeeId" in filter) return eq(financeContract.committeeId, filter.committeeId);
  return filter.pendingOnly ? eq(financeContract.status, "PENDING") : undefined;
}

export async function listContracts(filter: ContractFilter) {
  if ("editionId" in filter)
    await requireEditionOfficer(filter.personId, filter.editionId, "FINANZAS");
  const rows = await getDb()
    .select()
    .from(financeContract)
    .where(matching(filter))
    .orderBy(desc(financeContract.requestedAt), desc(financeContract.id));
  const [committees, editions, people] = await Promise.all([
    listCommitteesByIds([...new Set(rows.flatMap((r) => (r.committeeId ? [r.committeeId] : [])))]),
    listEditionRefs([...new Set(rows.flatMap((r) => (r.editionId ? [r.editionId] : [])))]),
    getPeopleByIds([
      ...new Set(
        rows.flatMap((r) =>
          [r.decidedById, r.requestedById].filter((id): id is string => id !== null),
        ),
      ),
    ]),
  ]);
  const names = new Map(committees.map((c) => [c.id, c.name]));
  return rows.map((row) => {
    const edition = row.editionId ? editions.get(row.editionId) : null;
    return {
      ...row,
      scopeName: edition
        ? [edition.eventName, edition.name].join(" · ")
        : (names.get(row.committeeId ?? "") ?? ""),
      requestedByName: people.get(row.requestedById ?? "")?.fullName,
      decidedByName: people.get(row.decidedById ?? "")?.fullName,
    };
  });
}

/** Decide la Presidencia o la VP Financiera titular, y queda con qué cargo. */
async function contractSeat(
  exec: Executor,
  personId: string,
  now: Date,
): Promise<"PRESIDENT" | "VP_FINANCE"> {
  if (await currentSeatAuthority(personId, "PRESIDENT", exec, now)) return "PRESIDENT";
  if ((await currentSeatAuthority(personId, "VP_FINANCE", exec, now)) === "HOLDER")
    return "VP_FINANCE";
  throw new DomainError(t("T-5176"));
}

export function decideContractAs(actor: Actor, id: string, raw: BoardDecision, now = new Date()) {
  return runCommand(actor, async (ctx) => {
    const input = readBoardDecision(raw);
    const personId = actor.personId;
    if (!personId) throw new DomainError(t("T-5176"));
    const seat = await contractSeat(ctx.tx, personId, now);
    const [row] = await ctx.tx
      .select()
      .from(financeContract)
      .where(eq(financeContract.id, id))
      .for("update");
    if (!row) throw new DomainError(t("T-032"));
    if (row.status !== "PENDING") throw new DomainError(t("T-2296"));
    const decision = {
      status: input.decision,
      decidedAt: now,
      decidedById: personId,
      decidedSeat: seat,
      decisionNote: input.note,
    };
    await ctx.tx.update(financeContract).set(decision).where(eq(financeContract.id, id));
    await ctx.audit({
      action: "contract.decided",
      entityType: "finance_contract",
      entityId: id,
      after: decision,
    });
    if (row.requestedById) {
      const committeeUrl = row.committeeId ? await committeeFinanceUrl(row.committeeId) : "/admin";
      await notifyApproval(ctx, [row.requestedById], {
        title: tList("T-5175")[1],
        body: [row.title, contractStatusLabel(input.decision), input.note]
          .filter(Boolean)
          .join(" · "),
        url: row.editionId ? `/app/macroeventos/${row.editionId}/contratos` : committeeUrl,
        dedupeKey: `contrato-decidido:${id}`,
      });
    }
  });
}

export function contractStatusLabel(status: typeof financeContract.$inferSelect.status) {
  return tLabels("T-5173", boardApprovalStatus.enumValues)[status];
}

type ContractAccess = { all: boolean; committees: string[]; personId?: string };

async function canRead(
  row: Pick<Contract, "committeeId" | "editionId">,
  access: ContractAccess,
): Promise<boolean> {
  if (access.all) return true;
  if (!row.editionId) return !!row.committeeId && access.committees.includes(row.committeeId);
  if (!access.personId) return false;
  try {
    await requireEditionOfficer(access.personId, row.editionId, "FINANZAS");
    return true;
  } catch (error) {
    if (error instanceof DomainError) return false;
    throw error;
  }
}

export async function contractFileUrl(id: string, slot: ContractFileSlot, access: ContractAccess) {
  const [row] = await getDb()
    .select({
      files: financeContract.files,
      committeeId: financeContract.committeeId,
      editionId: financeContract.editionId,
    })
    .from(financeContract)
    .where(eq(financeContract.id, id));
  if (!row) return null;
  if (!(await canRead(row, access))) return null;
  const attachment = row.files[slot];
  return presignRead(filedKey(id, slot, attachment.digest), 300, attachment.name);
}
