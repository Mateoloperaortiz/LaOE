import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import { notificationRequested } from "@/domain-events/comms";
import { eventOf } from "@/domain-events/define";
import { listCommitteesByIds, listTermRoster } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { splitTitleBody } from "@/shared/copy/render";
import { formatDate } from "@/shared/lib/dates";
import { workGroup, workGroupEvaluator } from "../schema";
import { countPendingFor } from "./evaluations";
import { loadPeopleFacts, loadTermFacts } from "./facts";
import { noticePush } from "./notices-push-pure";
import { computePerson, type Notice, noticesFor } from "./permanence-pure";

// Avisos de permanencia por push (ADR-038): el programado `notices` calcula cada día los avisos de
// cada activo del término vigente (la misma `noticesFor` de Mi OE) y los manda al bus con una clave
// por persona y aviso; comms descarta lo que ya entregó.

const BATCH = 100;

async function listEvaluatorIds(termId: string): Promise<Set<string>> {
  const rows = await getDb()
    .select({ personId: workGroupEvaluator.personId })
    .from(workGroupEvaluator)
    .innerJoin(workGroup, eq(workGroup.id, workGroupEvaluator.groupId))
    .where(eq(workGroup.termId, termId));
  return new Set(rows.map((row) => row.personId));
}

/** La `fecha` de un aviso, si es un día civil, escrita para leer. */
function withReadableDate(notice: Notice): Notice {
  const { fecha } = notice.values;
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return notice;
  }
  const readable = formatDate(new Date(`${fecha}T12:00:00Z`));
  return { ...notice, values: { ...notice.values, fecha: readable } };
}

async function enqueuePush(
  personId: string,
  push: NonNullable<ReturnType<typeof noticePush>>,
): Promise<void> {
  const { url, dedupeKey } = push;
  const { title, body } = splitTitleBody(push.text);
  await enqueueEvent(
    getDb(),
    eventOf(
      notificationRequested,
      { kind: "REMINDER", recipients: [{ personId }], title, body, url, dedupeKey },
      { dedupeKey },
    ),
  );
}

interface NoticesResult {
  people: number;
  enqueued: number;
}

export async function runNotices(now = new Date()): Promise<NoticesResult> {
  const term = await getCurrentTerm(now);
  const facts = term && (await loadTermFacts(term.id));
  if (!facts) {
    return { people: 0, enqueued: 0 };
  }
  const termId = facts.term.id;
  const roster = await listTermRoster(termId);
  const personIds = [
    ...new Set(roster.filter((row) => row.status === "ACTIVE").map((row) => row.personId)),
  ];
  const committeeNames = new Map(
    (await listCommitteesByIds([...new Set(roster.map((row) => row.committeeId))])).map((item) => [
      item.id,
      item.name,
    ]),
  );
  const evaluators = await listEvaluatorIds(termId);
  let enqueued = 0;
  for (let start = 0; start < personIds.length; start += BATCH) {
    const people = await loadPeopleFacts(facts, personIds.slice(start, start + BATCH));
    for (const person of people) {
      const result = computePerson(facts, person, now);
      const isEvaluator = evaluators.has(person.personId);
      const pendingEvaluations = isEvaluator ? await countPendingFor(person.personId, termId) : 0;
      const context = { pendingEvaluations, isEvaluator };
      const notices = noticesFor(facts.term, result, facts.config, now, context);
      for (const notice of notices) {
        const push = noticePush(withReadableDate(notice), {
          termId,
          personId: person.personId,
          committeeName: notice.committeeId ? (committeeNames.get(notice.committeeId) ?? "") : "",
          now,
        });
        if (!push) {
          continue;
        }
        await enqueuePush(person.personId, push);
        enqueued += 1;
      }
    }
  }
  return { people: personIds.length, enqueued };
}
