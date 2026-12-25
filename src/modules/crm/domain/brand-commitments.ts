import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireFound, requireRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { listCreativeApprovals } from "@/modules/comms";
import { listContracts } from "@/modules/finance";
import {
  currentSeatAuthority,
  getMembershipRef,
  getPeopleByIds,
  listAllCommittees,
  listCommitteeIdsForPersonInTerm,
  listMyCommitteeCapabilities,
  listScopeDirectorIds,
  notifyApproval,
} from "@/modules/people";
import { hasWorkCommitteeMembership } from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { brandCommitment, brandCommitmentUpdate } from "../schema";
import {
  allowedBrandUpdates,
  briefSchema,
  checkBrief,
  checkProgress,
  progressSchema,
} from "./brand-commitments-pure";

// ADR-219. Se comprueba el cargo específico, incluida la codirección, y la pertenencia
// que lo sostiene. Tener permiso técnico para administrar la cartelera no asigna una marca.
async function assignments(personId: string, termId: string, exec: Executor) {
  const member = await getMembershipRef(personId, exec);
  if (!member || !["ACTIVE", "HONORARY"].includes(member.status)) return [];
  const roles = await listMyCommitteeCapabilities(personId, termId, exec);
  if (!roles.length) return [];
  const ids = await listCommitteeIdsForPersonInTerm(personId, termId, exec);
  return roles.flatMap(({ committee, roles }) => {
    const marketing = roles.some((row) => row.roleCode === "MERCADEO");
    const liaison = roles.some((row) => row.roleCode === "RELACIONES_PUBLICAS");
    return ids.includes(committee.id) && (marketing || liaison)
      ? [{ id: committee.id, name: committee.name, marketing, liaison }]
      : [];
  });
}

type BrandRole = "marketing" | "liaison";

async function holdsRole(
  personId: string,
  role: BrandRole,
  at: { committeeId: string; termId: string },
  exec: Executor,
): Promise<boolean> {
  const own = await assignments(personId, at.termId, exec);
  return own.some((row) => row.id === at.committeeId && row[role]);
}

async function scope(personId: string | null, now: Date, exec: Executor) {
  if (!personId) return null;
  const term = await getCurrentTerm(now, exec);
  if (!term) return null;
  const own = await assignments(personId, term.id, exec);
  const all = Boolean(
    (await currentSeatAuthority(personId, "VP_PUBLIC_RELATIONS", exec, now)) ||
      (await currentSeatAuthority(personId, "VP_COMMUNICATIONS", exec, now)) ||
      (await hasWorkCommitteeMembership(personId, term.id, "CCM", exec)),
  );
  if (!all && !own.length) return null;
  return { termId: term.id, all, own, personId };
}

export async function canAccessBrandCommitments(personId: string, now = new Date()) {
  return Boolean(await scope(personId, now, getDb()));
}

type Scope = NonNullable<Awaited<ReturnType<typeof scope>>>;
function visibility(access: Scope) {
  return and(
    eq(brandCommitment.termId, access.termId),
    access.all
      ? undefined
      : inArray(
          brandCommitment.committeeId,
          access.own.map((row) => row.id),
        ),
  );
}

export async function listBrandCommitments(personId: string, now = new Date()) {
  const db = getDb();
  const access = await scope(personId, now, db);
  if (!access) return null;
  const [committees, rows] = await Promise.all([
    access.all ? listAllCommittees() : access.own,
    db
      .select({
        id: brandCommitment.id,
        brand: brandCommitment.brand,
        title: brandCommitment.title,
        committeeId: brandCommitment.committeeId,
        channel: brandCommitment.channel,
        dueOn: brandCommitment.dueOn,
        status: brandCommitment.status,
      })
      .from(brandCommitment)
      .where(visibility(access))
      .orderBy(asc(brandCommitment.dueOn), asc(brandCommitment.id)),
  ]);
  const names = new Map(committees.map((item) => [item.id, item.name]));
  return {
    marketing: access.own.filter((row) => row.marketing),
    committees: committees.filter((item) => rows.some((row) => row.committeeId === item.id)),
    rows: rows.map((row) => ({ ...row, committee: names.get(row.committeeId) })),
  };
}

// De los expedientes solo pasan a Mi OE el identificador, el título y la fecha.
// Cada módulo sigue custodiando los archivos, respaldos y datos financieros.
async function signedContracts(committeeId: string) {
  return (await listContracts({ committeeId })).flatMap((row) =>
    row.status === "APPROVED" && row.decidedAt
      ? [{ id: row.id, title: row.title, signedOn: todayKey(row.decidedAt) }]
      : [],
  );
}

async function publishedPieces(committeeId: string) {
  return (await listCreativeApprovals({ committeeId })).flatMap((row) =>
    row.status === "APPROVED" && row.publishedAt
      ? [{ id: row.id, title: row.title, publishedOn: todayKey(row.publishedAt) }]
      : [],
  );
}

export async function brandFormFor(personId: string, committeeId: string, now = new Date()) {
  const db = getDb();
  const term = await getCurrentTerm(now);
  if (!term) return null;
  const committee = (await assignments(personId, term.id, db)).find(
    (row) => row.id === committeeId && row.marketing,
  );
  if (!committee) return null;
  const ids = await listScopeDirectorIds(term.id, [`c:${committeeId}`]);
  const [contracts, names, roles] = await Promise.all([
    signedContracts(committeeId),
    getPeopleByIds(ids),
    Promise.all(
      ids.map(async (id) => ({
        id,
        role: (await assignments(id, term.id, db)).find((row) => row.id === committeeId),
      })),
    ),
  ]);
  const options = (role: BrandRole) =>
    roles.flatMap((row) => {
      const name = names.get(row.id)?.fullName;
      return row.role?.[role] && name ? [{ id: row.id, name }] : [];
    });
  return { committee, contracts, marketing: options("marketing"), liaisons: options("liaison") };
}

export async function getBrandCommitment(personId: string, id: string, now = new Date()) {
  const db = getDb();
  const access = await scope(personId, now, db);
  if (!access) return null;
  const [row] = await db
    .select()
    .from(brandCommitment)
    .where(and(eq(brandCommitment.id, id), visibility(access)));
  if (!row) return null;
  const own = access.own.find((item) => item.id === row.committeeId);
  const allowed = allowedBrandUpdates(row.status, Boolean(own?.marketing), Boolean(own?.liaison));
  const history = await db
    .select()
    .from(brandCommitmentUpdate)
    .where(eq(brandCommitmentUpdate.commitmentId, row.id))
    .orderBy(desc(brandCommitmentUpdate.revision));
  const [people, committees, contracts, pieces] = await Promise.all([
    getPeopleByIds(
      uniqueIds([
        row.marketingId,
        row.liaisonId,
        row.createdById,
        ...history.map((item) => item.authorId),
      ]),
    ),
    listAllCommittees(),
    row.contractId ? signedContracts(row.committeeId) : [],
    allowed.DELIVER || history.some((entry) => entry.creativeId)
      ? publishedPieces(row.committeeId)
      : [],
  ]);
  return {
    ...row,
    committee: committees.find((item) => item.id === row.committeeId)?.name,
    marketing: people.get(row.marketingId)?.fullName,
    liaison: people.get(row.liaisonId)?.fullName,
    creator: people.get(row.createdById)?.fullName,
    contract: contracts.find((item) => item.id === row.contractId)?.title,
    allowed,
    pieces: allowed.DELIVER ? pieces.filter((piece) => piece.publishedOn >= row.signedOn) : [],
    history: history.map((item) => ({
      ...item,
      author: people.get(item.authorId)?.fullName,
      piece: pieces.find((piece) => piece.id === item.creativeId)?.title,
    })),
  };
}

async function notifyOwners(ctx: CommandContext, row: typeof brandCommitment.$inferSelect) {
  const recipients = new Set<string>();
  for (const [id, role] of [
    [row.marketingId, "marketing"],
    [row.liaisonId, "liaison"],
  ] as const) {
    if (ctx.actor.personId === id) continue;
    if (await holdsRole(id, role, row, ctx.tx)) recipients.add(id);
  }
  await notifyApproval(ctx, [...recipients], {
    title: t("T-5561"),
    body: row.title,
    url: `/app/marcas?id=${row.id}`,
    dedupeKey: `brand:${row.id}:${row.revision}`,
  });
}

/** La fecha de firma del contrato del comité; solo la lee quien es su Mercadeo. */
async function contractSignedOn(
  personId: string | null,
  committeeId: string,
  contractId: string,
  now: Date,
): Promise<string | undefined> {
  const term = await getCurrentTerm(now);
  if (
    !term ||
    !personId ||
    !(await holdsRole(personId, "marketing", { committeeId, termId: term.id }, getDb()))
  ) {
    throw new DomainError(t("T-5573"));
  }
  const contracts = await signedContracts(committeeId);
  return contracts.find((row) => row.id === contractId)?.signedOn;
}

export async function createBrandCommitmentAs(actor: Actor, raw: unknown, now = new Date()) {
  const input = briefSchema.parse(raw);
  const { committeeId, contractId } = input;
  // El contrato firmado es definitivo. Se consulta por la API de Finanzas antes de tomar
  // la conexión de la transacción. Dentro se vuelven a comprobar el cargo y los responsables.
  const signedOn = contractId
    ? await contractSignedOn(actor.personId, committeeId, contractId, now)
    : input.signedOn;
  const date = checkBrief(input, signedOn, todayKey(now));
  return runCommand(actor, async (ctx) => {
    const term = await getCurrentTerm(now, ctx.tx);
    if (!actor.personId || !term) throw new DomainError(t("T-5573"));
    const holds = (personId: string, role: BrandRole) =>
      holdsRole(personId, role, { committeeId, termId: term.id }, ctx.tx);
    if (!(await holds(actor.personId, "marketing"))) throw new DomainError(t("T-5573"));
    if (
      !(await holds(input.marketingId, "marketing")) ||
      !(await holds(input.liaisonId, "liaison"))
    ) {
      throw new DomainError(t("T-5576"));
    }
    const row = await requireRow(
      ctx.tx
        .insert(brandCommitment)
        .values({
          ...input,
          signedOn: date,
          termId: term.id,
          createdById: actor.personId,
          requirements: input.requirements || null,
          agreementRef: input.agreementRef ?? null,
          contractId: contractId ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning(),
      t("T-5579"),
    );
    await ctx.audit({
      action: "brand.created",
      entityType: "brand_commitment",
      entityId: row.id,
      after: {
        committeeId: row.committeeId,
        termId: row.termId,
        status: row.status,
        dueOn: row.dueOn,
      },
    });
    await notifyOwners(ctx, row);
    return row.id;
  });
}

export async function updateBrandCommitmentAs(actor: Actor, raw: unknown, now = new Date()) {
  const input = progressSchema.parse(raw);
  checkProgress(input);
  // Una pieza publicada es definitiva. Solo Mercadeo del comité puede escogerla.
  if (input.creativeId) {
    const detail = actor.personId && (await getBrandCommitment(actor.personId, input.id, now));
    if (
      !detail ||
      !detail.allowed.DELIVER ||
      !detail.pieces.some((piece) => piece.id === input.creativeId)
    ) {
      throw new DomainError(t("T-5578"));
    }
  }
  return runCommand(actor, async (ctx) => {
    const access = requireFound(await scope(actor.personId, now, ctx.tx), t("T-5573"));
    const row = await requireRow(
      ctx.tx
        .select()
        .from(brandCommitment)
        .where(and(eq(brandCommitment.id, input.id), visibility(access)))
        .for("update"),
      t("T-5573"),
    );
    if (input.revision !== row.revision) throw new DomainError(t("T-5579"));
    const role = access.own.find((item) => item.id === row.committeeId);
    const status = allowedBrandUpdates(
      row.status,
      Boolean(role?.marketing),
      Boolean(role?.liaison),
    )[input.kind];
    if (!status) throw new DomainError(t("T-5573"));
    const revision = row.revision + 1;
    await ctx.tx.insert(brandCommitmentUpdate).values({
      commitmentId: row.id,
      revision,
      kind: input.kind,
      authorId: access.personId,
      body: input.body,
      evidenceUrl: input.evidenceUrl ?? null,
      creativeId: input.creativeId ?? null,
      createdAt: now,
    });
    const changed = await requireRow(
      ctx.tx
        .update(brandCommitment)
        .set({ status, revision, updatedAt: now })
        .where(eq(brandCommitment.id, row.id))
        .returning(),
      t("T-5579"),
    );
    await ctx.audit({
      action: "brand.updated",
      entityType: "brand_commitment",
      entityId: row.id,
      before: { status: row.status, revision: row.revision },
      after: { status, revision, kind: input.kind },
    });
    await notifyOwners(ctx, changed);
  });
}
