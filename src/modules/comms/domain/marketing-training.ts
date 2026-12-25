import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type Executor, runCommand } from "@/db/tx";
import { currentSeatAuthority, getPeopleByIds, marketingParticipants } from "@/modules/people";
import { listWorkCommitteeMemberIds } from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { marketingCheckin, marketingWorkshop } from "../schema";

async function scope(personId: string, now: Date, exec: Executor) {
  const term = await getCurrentTerm(now, exec);
  if (!term) return null;
  const vp = await currentSeatAuthority(personId, "VP_COMMUNICATIONS", exec, now);
  const ccm = await listWorkCommitteeMemberIds(term.id, "CCM", exec);
  const directors = await marketingParticipants(term.id, exec);
  const participantIds = new Set([...directors.committee, ...directors.macro, ...ccm]);
  if (!vp && !participantIds.has(personId)) return null;
  return {
    manages: Boolean(vp),
    ids: vp ? [...participantIds] : [personId],
    ccm,
    ...directors,
    term,
    year: Number(todayKey(now).slice(0, 4)),
  };
}

async function managedScope(actor: Actor, now: Date, exec: Executor) {
  const access = actor.personId && (await scope(actor.personId, now, exec));
  if (!access || !access.manages) throw new DomainError(t("T-032"));
  return access;
}

export async function communicationsTrainingFor(personId: string, now = new Date()) {
  const db = getDb();
  const access = await scope(personId, now, db);
  if (!access) return null;
  const { ids, term, year, manages } = access;
  const [people, workshops, meetings] = await Promise.all([
    getPeopleByIds(ids),
    db
      .select({
        personId: marketingWorkshop.personId,
        workshop: marketingWorkshop.workshop,
        day: marketingWorkshop.attendedOn,
      })
      .from(marketingWorkshop)
      .where(and(eq(marketingWorkshop.year, year), inArray(marketingWorkshop.personId, ids)))
      .orderBy(asc(marketingWorkshop.workshop)),
    db
      .select({
        personId: marketingCheckin.personId,
        day: marketingCheckin.metOn,
        agreement: marketingCheckin.agreement,
      })
      .from(marketingCheckin)
      .where(
        and(
          eq(marketingCheckin.termId, term.id),
          inArray(
            marketingCheckin.personId,
            ids.filter((id) => access.macro.includes(id)),
          ),
        ),
      )
      .orderBy(desc(marketingCheckin.metOn)),
  ]);
  const participants = ids
    .map((id) => ({
      id,
      name: people.get(id)?.fullName ?? "",
      macro: access.macro.includes(id),
      committee: access.committee.includes(id),
      ccm: access.ccm.includes(id),
      meetings: meetings
        .filter((row) => row.personId === id)
        .map(({ day, agreement }) => ({ day, agreement })),
      completed: workshops.filter((row) => row.personId === id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { manages, participants, year, startsOn: term.startsOn, today: todayKey(now) };
}

const attendance = z
  .object({ personId: z.cuid2(), day: z.iso.date(), workshop: z.number().int().min(1).max(5) })
  .strict();
export async function recordTrainingAs(
  actor: Actor,
  raw: z.input<typeof attendance>,
  now = new Date(),
) {
  const input = attendance.parse(raw);
  return runCommand(actor, async (ctx) => {
    const access = await managedScope(actor, now, ctx.tx);
    if (!access.ids.includes(input.personId)) throw new DomainError(t("T-032"));
    if (input.day > todayKey(now) || Number(input.day.slice(0, 4)) !== access.year)
      throw new DomainError(t("T-5868"));
    const [saved] = await ctx.tx
      .insert(marketingWorkshop)
      .values({
        personId: input.personId,
        workshop: input.workshop,
        attendedOn: input.day,
        year: access.year,
        recordedBy: actor.personId,
      })
      .onConflictDoNothing()
      .returning({ id: marketingWorkshop.id });
    if (!saved) {
      const [prior] = await ctx.tx
        .select({ day: marketingWorkshop.attendedOn })
        .from(marketingWorkshop)
        .where(
          and(
            eq(marketingWorkshop.personId, input.personId),
            eq(marketingWorkshop.year, access.year),
            eq(marketingWorkshop.workshop, input.workshop),
          ),
        );
      if (prior?.day !== input.day) throw new DomainError(t("T-5869"));
      return;
    }
    await ctx.audit({
      action: "marketing.workshop-attended",
      entityType: "marketing_workshop",
      entityId: saved.id,
      after: { workshop: input.workshop, year: access.year },
    });
  });
}

const checkin = z
  .object({ personId: z.cuid2(), day: z.iso.date(), agreement: z.string().trim().min(1).max(1200) })
  .strict();
export async function recordMarketingCheckinAs(
  actor: Actor,
  raw: z.input<typeof checkin>,
  now = new Date(),
) {
  const input = checkin.parse(raw);
  return runCommand(actor, async (ctx) => {
    const access = await managedScope(actor, now, ctx.tx);
    if (!access.macro.includes(input.personId)) throw new DomainError(t("T-032"));
    if (input.day > todayKey(now) || input.day < access.term.startsOn)
      throw new DomainError(t("T-5868"));
    const [saved] = await ctx.tx
      .insert(marketingCheckin)
      .values({
        personId: input.personId,
        metOn: input.day,
        termId: access.term.id,
        recordedBy: actor.personId,
        agreement: input.agreement,
      })
      .onConflictDoNothing()
      .returning({ id: marketingCheckin.id });
    if (!saved) {
      const [prior] = await ctx.tx
        .select({ agreement: marketingCheckin.agreement })
        .from(marketingCheckin)
        .where(
          and(
            eq(marketingCheckin.personId, input.personId),
            eq(marketingCheckin.termId, access.term.id),
            eq(marketingCheckin.metOn, input.day),
          ),
        );
      if (prior?.agreement !== input.agreement) throw new DomainError(t("T-5869"));
      return;
    }
    await ctx.audit({
      action: "marketing.checkin",
      entityType: "marketing_checkin",
      entityId: saved.id,
      after: { termId: access.term.id },
    });
  });
}
