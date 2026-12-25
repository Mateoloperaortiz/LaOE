import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { requireFound, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { membershipChanged, personAdmitted, stageChanged } from "@/domain-events/people";
import { getEnv } from "@/env";
import { requirePrivacyPolicyVersion } from "@/modules/system";
import { getTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import { committee, membership, membershipEvent, person } from "../schema";
import { MEMBER_ROLE } from "./committee-direction-pure";
import { setCommitteeMemberships } from "./committee-memberships";
import { recordConsent } from "./consents";
import { hasInstitutionalDomain } from "./person-pure";

// "Dar de alta" (ADR-002, ADR-003, ADR-037): junto con el roster, el único camino a la membresía.

export const admitInputSchema = z.object({
  termId: z.string().trim().min(1),
  committeeIds: z
    .array(z.string().trim().min(1))
    .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
    .min(1),
});

export type AdmitInput = z.infer<typeof admitInputSchema>;

export function isInstitutionalEmail(
  email: string,
  domains = getEnv().INSTITUTIONAL_EMAIL_DOMAINS,
) {
  return hasInstitutionalDomain(email, domains);
}

export async function admitPerson(
  ctx: CommandContext,
  personId: string,
  input: AdmitInput,
): Promise<{ membershipId: string }> {
  await requirePrivacyPolicyVersion(ctx, "admin");
  const subject = await requireRow(
    ctx.tx.select().from(person).where(eq(person.id, personId)).for("update"),
  );
  if (subject.kind !== "STUDENT") {
    throw new DomainError(t("T-988"));
  }
  if (!isInstitutionalEmail(subject.email)) {
    throw new DomainError(t("T-987"), "email");
  }
  const [existing] = await ctx.tx
    .select({ id: membership.id })
    .from(membership)
    .where(eq(membership.personId, personId))
    .limit(1);
  if (existing) {
    throw new DomainError(
      t("T-986", { nombre: `${subject.firstName} ${subject.lastName}`.trim() }),
    );
  }
  const term = requireFound(await getTerm(input.termId), t("T-989"), "termId");
  const committeeIds = [...new Set(input.committeeIds)];
  const committees = await ctx.tx
    .select({ id: committee.id, name: committee.name })
    .from(committee)
    .where(inArray(committee.id, committeeIds));
  if (committees.length !== committeeIds.length) {
    throw new DomainError(t("T-032"), "committeeIds");
  }
  const created = await writtenRow(
    ctx.tx
      .insert(membership)
      .values({ personId, status: "ACTIVE", firstTermId: term.id })
      .returning({ id: membership.id }),
  );
  await ctx.tx.insert(membershipEvent).values({
    membershipId: created.id,
    fromStatus: null,
    toStatus: "ACTIVE",
    reason: null,
    actorId: ctx.actor.personId,
  });
  await ctx.tx.update(person).set({ stage: "MEMBER" }).where(eq(person.id, personId));
  await setCommitteeMemberships(
    ctx,
    personId,
    term.id,
    committeeIds.map((committeeId) => ({
      committeeId,
      roleCode: MEMBER_ROLE,
      transferredIn: false,
    })),
  );
  await recordConsent(ctx, personId, { purpose: "MEMBERSHIP", source: "ADMIN" });
  await ctx.audit({
    action: "membership.created",
    entityType: "membership",
    entityId: created.id,
    before: { stage: subject.stage },
    after: { status: "ACTIVE", firstTermId: term.id, committeeIds },
  });
  await ctx.emit(
    eventOf(membershipChanged, {
      actorId: ctx.actor.personId,
      personId,
      from: null,
      to: "ACTIVE",
      reason: null,
    }),
  );
  await ctx.emit(
    eventOf(stageChanged, {
      actorId: ctx.actor.personId,
      personId,
      from: subject.stage,
      to: "MEMBER",
    }),
  );
  await ctx.emit(
    eventOf(personAdmitted, {
      actorId: ctx.actor.personId,
      personId,
      termId: term.id,
      termCode: term.code,
      email: subject.email,
      firstName: subject.preferredName || subject.firstName,
      committees: committees.map((row) => row.name),
    }),
  );
  return { membershipId: created.id };
}
