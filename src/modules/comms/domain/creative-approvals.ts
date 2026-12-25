import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type Executor, enqueueEvent, runCommand } from "@/db/tx";
import { creativeUploadExpires } from "@/domain-events/comms";
import { eventOf } from "@/domain-events/define";
import { createAnnouncement, isCreativeOnBoard, publishAnnouncement } from "@/modules/content";
import { listEditionRefs } from "@/modules/events";
import {
  type BoardDecision,
  boardApprovalLabel,
  getPeopleByIds,
  listCommitteesByIds,
  notifyApproval,
  readBoardDecision,
  requireApprovalAuthority,
  requireEditionOfficer,
  seatDeciders,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import {
  archiveReviewFile,
  ownsReviewUpload,
  reviewId,
  reviewUpload,
  signReviewUpload,
  submittedReviewFile,
} from "@/shared/adapters/review-file";
import { deleteObject, presignRead } from "@/shared/adapters/storage";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { creativeApproval } from "../schema";
import {
  canReadMentoredPiece,
  marketingAttribution,
  notifyPublishedForMentoring,
} from "./creative-mentoring";

export const creativeRequestSchema = z.object({
  id: reviewId,
  title: z.string().trim().min(2).max(140),
  marketingAssignmentId: z.string().min(1).max(160).optional(),
  channel: z.string().trim().min(2).max(120).nullable(),
  caption: z.string().trim().max(20_000).default(""),
  file: submittedReviewFile,
});

// ADR-223. El comité conserva sus claves históricas. El prefijo de una edición
// es distinto incluso cuando el identificador coincide con el de un comité.
type Origin = string | { editionId: string };

function source(origin: Origin) {
  if (typeof origin === "string") {
    if (!origin) throw new DomainError(t("T-032"));
    return { committeeId: origin, editionId: null, prefix: origin };
  }
  if (!origin.editionId) throw new DomainError(t("T-032"));
  return { committeeId: null, editionId: origin.editionId, prefix: `edition${origin.editionId}` };
}

const uploadPrefix = (prefix: string, owner: string, id: string, digest: string) =>
  `creatives/incoming/${prefix}/${owner}/${id}/${digest}`;
const archiveKey = (id: string, digest: string) => `creatives/files/${id}/${digest}`;

export async function prepareCreativeUpload(
  owner: string,
  origin: Origin,
  raw: z.input<typeof reviewUpload>,
  now = new Date(),
) {
  const { editionId, prefix } = source(origin);
  if (editionId) await requireEditionOfficer(owner, editionId, "MERCADEO", getDb(), now);
  const { id, digest, byteSize } = reviewUpload.parse(raw);
  const signed = await signReviewUpload(uploadPrefix(prefix, owner, id, digest), byteSize);
  await enqueueEvent(
    getDb(),
    eventOf(creativeUploadExpires, { key: signed.key }),
    new Date(Date.now() + 86_400_000),
  );
  return signed;
}

export async function requestCreativeAs(
  actor: Actor,
  origin: Origin,
  raw: z.input<typeof creativeRequestSchema>,
  now = new Date(),
) {
  const owner = actor.personId;
  if (!owner) throw new DomainError(t("T-032"));
  const { committeeId, editionId, prefix } = source(origin);
  const {
    id,
    title,
    caption,
    channel: rawChannel,
    file,
    marketingAssignmentId,
  } = creativeRequestSchema.parse(raw);
  if (
    editionId &&
    (marketingAssignmentId ||
      !rawChannel ||
      /[\p{Cc}]/u.test(rawChannel) ||
      rawChannel.toLocaleLowerCase("es") === tList("T-5181")[0].toLocaleLowerCase("es"))
  ) {
    throw new DomainError(t("T-5905"));
  }
  const channel = marketingAssignmentId ? tList("T-5186")[1] : rawChannel;
  if (!ownsReviewUpload(uploadPrefix(prefix, owner, id, file.digest), file.key))
    throw new DomainError(t("T-5180"));
  let archived: string | null = null;
  const result = await runCommand(actor, async (ctx) => {
    // Dos reintentos de la misma solicitud comparten la copia archivada y la notificación.
    await lockCreative(ctx.tx, id);
    if (editionId) await requireEditionOfficer(owner, editionId, "MERCADEO", ctx.tx, now);
    const [existing] = await ctx.tx
      .select()
      .from(creativeApproval)
      .where(eq(creativeApproval.id, id));
    if (existing) {
      if (
        existing.committeeId !== committeeId ||
        existing.editionId !== editionId ||
        existing.requestedById !== owner ||
        existing.title !== title ||
        existing.marketingAssignmentId !== (marketingAssignmentId ?? null) ||
        existing.channel !== channel ||
        existing.caption !== caption ||
        existing.fileName !== file.name ||
        existing.digest !== file.digest
      )
        throw new DomainError(t("T-5169"));
      return { id };
    }
    const key = archiveKey(id, file.digest);
    const attribution =
      committeeId && marketingAssignmentId
        ? await marketingAttribution(committeeId, marketingAssignmentId, now, ctx.tx)
        : {};
    const values = {
      ...attribution,
      channelVerified: true,
      id,
      title,
      caption,
      channel,
      committeeId,
      editionId,
      fileName: file.name,
      digest: file.digest,
      requestedById: owner,
      requestedAt: now,
    };
    archived = key;
    await archiveReviewFile(file.key, key, file.digest, t("T-5180"));
    await ctx.tx.insert(creativeApproval).values(values);
    await ctx.audit({
      action: "creative.requested",
      entityType: "creative_approval",
      entityId: id,
      after: values,
    });
    const term = await getCurrentTerm(now, ctx.tx);
    if (term)
      await notifyApproval(ctx, await seatDeciders("VP_COMMUNICATIONS", term.id, ctx.tx), {
        title: tList("T-5179")[0],
        body: title,
        url: `/admin/avales?pieza=${id}`,
        dedupeKey: `pieza-pedida:${id}`,
      });
    return { id };
  }).catch(async (error: unknown) => {
    // La copia se archiva antes del cierre. Si la transacción falla, también al confirmarse, se borra.
    if (archived) await discardArchived(id, archived).catch(() => undefined);
    throw error;
  });
  await Promise.allSettled([deleteObject(file.key)]);
  return result;
}

/** Serializa los envíos de una misma pieza, que archivan en la misma clave. */
function lockCreative(exec: Executor, id: string) {
  return exec.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`creative:${id}`}, 0))`);
}

/**
 * Borra la copia archivada de un envío que no se confirmó. Toma el candado de la pieza para no
 * cruzarse con otro envío del mismo id, que archiva en la misma clave, y no borra si ese otro envío
 * ya dejó su fila con esa misma copia.
 */
async function discardArchived(id: string, key: string) {
  await getDb().transaction(async (tx) => {
    await lockCreative(tx, id);
    const [row] = await tx
      .select({ digest: creativeApproval.digest })
      .from(creativeApproval)
      .where(eq(creativeApproval.id, id));
    if (!row || archiveKey(id, row.digest) !== key) await Promise.allSettled([deleteObject(key)]);
  });
}

export async function creativeFileUrl(
  id: string,
  access: { all: boolean; committees: string[]; readableCommittees: string[]; personId?: string },
  now = new Date(),
) {
  const [row] = await getDb().select().from(creativeApproval).where(eq(creativeApproval.id, id));
  if (!row) return null;
  if (row.editionId) {
    if (!access.all) {
      try {
        await requireEditionOfficer(
          access.personId ?? null,
          row.editionId,
          "MERCADEO",
          getDb(),
          now,
        );
      } catch (error) {
        if (error instanceof DomainError) return null;
        throw error;
      }
    }
    return presignRead(archiveKey(id, row.digest), 300, row.fileName);
  }
  if (!row.committeeId) return null;
  const reviewer =
    access.all ||
    access.committees.includes(row.committeeId) ||
    Boolean(
      row.marketingAssignmentId &&
        access.personId &&
        (await canReadMentoredPiece(access.personId, id)),
    );
  if (
    !reviewer &&
    (!access.readableCommittees.includes(row.committeeId) ||
      row.channel !== null ||
      !row.publishedAt ||
      !(await isCreativeOnBoard(row.id, row.committeeId)))
  )
    return null;
  return presignRead(archiveKey(id, row.digest), 300, row.fileName);
}

export function publishCreativeAs(actor: Actor, origin: Origin, id: string, now = new Date()) {
  return runCommand(actor, async (ctx) => {
    if (!actor.personId) throw new DomainError(t("T-032"));
    const { committeeId, editionId } = source(origin);
    if (editionId) await requireEditionOfficer(actor.personId, editionId, "MERCADEO", ctx.tx, now);
    const [row] = await ctx.tx
      .select()
      .from(creativeApproval)
      .where(eq(creativeApproval.id, id))
      .for("update");
    if (!row || row.committeeId !== committeeId || row.editionId !== editionId)
      throw new DomainError(t("T-032"));
    if (row.status !== "APPROVED") throw new DomainError(t("T-5183"));
    if (row.publishedAt) return;
    if (row.channel === null) {
      if (!committeeId) throw new DomainError(t("T-5905"));
      const post = await createAnnouncement(
        ctx,
        { title: row.title, body: row.caption, audience: "MEMBERS", committeeId, pinned: false },
        id,
      );
      await publishAnnouncement(ctx, post.id, now);
    }
    const publication = { publishedAt: now, publishedById: actor.personId };
    await ctx.tx.update(creativeApproval).set(publication).where(eq(creativeApproval.id, id));
    await ctx.audit({
      action: "creative.published",
      entityType: "creative_approval",
      entityId: id,
      after: { ...publication, channel: row.channel, committeeId, editionId },
    });
    if (row.marketingAssignmentId) await notifyPublishedForMentoring(ctx, id);
  });
}

export async function listCreativeApprovals(
  filter:
    | { committeeId: string }
    | { pendingOnly: boolean }
    | { editionId: string; personId: string },
  now = new Date(),
) {
  if ("editionId" in filter)
    await requireEditionOfficer(filter.personId, filter.editionId, "MERCADEO", getDb(), now);
  const where =
    "editionId" in filter
      ? eq(creativeApproval.editionId, filter.editionId)
      : "committeeId" in filter
        ? eq(creativeApproval.committeeId, filter.committeeId)
        : filter.pendingOnly
          ? eq(creativeApproval.status, "PENDING")
          : undefined;
  const rows = await getDb()
    .select()
    .from(creativeApproval)
    .where(where)
    .orderBy(desc(creativeApproval.requestedAt), desc(creativeApproval.id));
  const [committees, editions, people] = await Promise.all([
    listCommitteesByIds([
      ...new Set(rows.flatMap((row) => (row.committeeId ? [row.committeeId] : []))),
    ]),
    listEditionRefs([...new Set(rows.flatMap((row) => (row.editionId ? [row.editionId] : [])))]),
    getPeopleByIds([
      ...new Set(
        rows
          .flatMap((row) => [row.requestedById, row.decidedById, row.publishedById])
          .filter((id): id is string => id !== null),
      ),
    ]),
  ]);
  const names = new Map(committees.map((c) => [c.id, c.name]));
  // La Mesa y la columna común de Avales muestran el origen del expediente.
  const originNames = new Map(
    [...editions].map(([id, edition]) => [id, `${edition.eventName} · ${edition.name}`]),
  );
  return rows.map((row) => ({
    ...row,
    committeeName: row.committeeId
      ? (names.get(row.committeeId) ?? "")
      : (originNames.get(row.editionId ?? "") ?? ""),
    requestedByName: people.get(row.requestedById ?? "")?.fullName,
    decidedByName: people.get(row.decidedById ?? "")?.fullName,
    publishedByName: people.get(row.publishedById ?? "")?.fullName,
  }));
}

export function decideCreativeAs(actor: Actor, id: string, raw: BoardDecision, now = new Date()) {
  return runCommand(actor, async (ctx) => {
    const input = readBoardDecision(raw);
    const authority = await requireApprovalAuthority(ctx, "VP_COMMUNICATIONS", now);
    const [row] = await ctx.tx
      .select()
      .from(creativeApproval)
      .where(eq(creativeApproval.id, id))
      .for("update");
    if (!row) throw new DomainError(t("T-032"));
    if (row.status !== "PENDING") throw new DomainError(t("T-2296"));
    const decision = {
      status: input.decision,
      decisionNote: input.note,
      decidedAt: now,
      decidedById: actor.personId,
      decidedAs: authority,
    };
    await ctx.tx.update(creativeApproval).set(decision).where(eq(creativeApproval.id, id));
    await ctx.audit({
      action: "creative.decided",
      entityType: "creative_approval",
      entityId: id,
      before: { status: row.status },
      after: decision,
    });
    if (row.requestedById) {
      const [committee] = row.committeeId ? await listCommitteesByIds([row.committeeId]) : [];
      await notifyApproval(ctx, [row.requestedById], {
        title: tList("T-5179")[1],
        body: [row.title, boardApprovalLabel(decision.status), input.note]
          .filter(Boolean)
          .join(" · "),
        url: row.editionId
          ? `/app/macroeventos/${row.editionId}/piezas#${row.id}`
          : committee
            ? `/admin/comites/${committee.slug}?area=comunicacion`
            : "/admin",
        dedupeKey: `pieza-decidida:${id}`,
      });
    }
  });
}
