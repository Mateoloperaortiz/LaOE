import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type Executor, runCommand } from "@/db/tx";
import { committeeMembership, person } from "../schema";
import { liveCommitteeMembershipIn } from "./committees";

// La capa social (ADR-175): la actividad de una persona se ve en la comunidad solo si ella lo
// prendió.

export async function getSocialVisible(personId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ visible: person.socialVisible })
    .from(person)
    .where(eq(person.id, personId));
  return row?.visible ?? false;
}

/** Deja afuera a las personas anonimizadas. */
export async function socialVisibleIds(personIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(personIds)];
  if (ids.length === 0) return new Set();
  const rows = await getDb()
    .select({ id: person.id })
    .from(person)
    .where(
      and(inArray(person.id, ids), eq(person.socialVisible, true), isNull(person.anonymizedAt)),
    );
  return new Set(rows.map((row) => row.id));
}

/** Apagarla la esconde desde ya, también lo que ya salió. */
export function setSocialVisibleAs(actor: Actor, visible: boolean): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const personId = ctx.actor.personId;
    if (!personId) return;
    await ctx.tx.update(person).set({ socialVisible: visible }).where(eq(person.id, personId));
    await ctx.audit({
      action: "person.social-visibility",
      entityType: "person",
      entityId: personId,
      after: { socialVisible: visible },
    });
  });
}

export async function committeeMembersAmong(
  committeeId: string,
  termId: string,
  personIds: string[],
  exec: Executor = getDb(),
): Promise<Set<string>> {
  const ids = [...new Set(personIds)];
  if (ids.length === 0) return new Set();
  const rows = await exec
    .select({ id: committeeMembership.personId })
    .from(committeeMembership)
    .where(
      and(
        eq(committeeMembership.committeeId, committeeId),
        liveCommitteeMembershipIn(termId),
        inArray(committeeMembership.personId, ids),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

export async function listCommitteeMates(
  committeeId: string,
  termId: string,
): Promise<Array<{ id: string; name: string }>> {
  const rows = await getDb()
    .select({ id: person.id, name: person.fullName })
    .from(committeeMembership)
    .innerJoin(person, eq(person.id, committeeMembership.personId))
    .where(
      and(
        eq(committeeMembership.committeeId, committeeId),
        liveCommitteeMembershipIn(termId),
        isNull(person.anonymizedAt),
      ),
    );
  return rows
    .map((row) => ({ id: row.id, name: row.name?.trim() ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}
