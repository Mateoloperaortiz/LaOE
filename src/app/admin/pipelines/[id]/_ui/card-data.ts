import {
  type getCard,
  listInteractions,
  listOrganizationInteractions,
  listOrganizationOptions,
  listTasks,
} from "@/modules/crm";
import { listEditionOptions } from "@/modules/events";
import { getFormView, getSubmission } from "@/modules/forms";
import {
  getMembershipRef,
  getPersonRecord,
  listCommitteesForSelection,
  searchPeople,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";

export type Card = NonNullable<Awaited<ReturnType<typeof getCard>>>;
export type CardDetail = Awaited<ReturnType<typeof loadCardDetail>>;
export type AdmissionChoices = Awaited<ReturnType<typeof loadAdmissionChoices>>;
export type NewCardChoices = Awaited<ReturnType<typeof loadNewCardChoices>>;

function subjectTimeline(card: Card) {
  if (card.personId) return listInteractions(card.personId, "ALL", 20);
  return card.organizationId ? listOrganizationInteractions(card.organizationId, 20) : [];
}

export async function loadCardDetail(card: Card) {
  const [submission, timeline, tasks, person, membership] = await Promise.all([
    card.submissionId ? getSubmission(card.submissionId) : null,
    subjectTimeline(card),
    listTasks({
      q: "",
      page: 1,
      pageSize: 20,
      ...(card.personId
        ? { personId: card.personId }
        : { organizationId: card.organizationId ?? "" }),
    }),
    card.personId ? getPersonRecord(card.personId) : null,
    card.personId ? getMembershipRef(card.personId) : null,
  ]);
  return {
    submission,
    form: submission ? await getFormView(submission.formId) : null,
    timeline,
    tasks: tasks.rows,
    // Solo desde una tarjeta abierta: una perdida se vuelve a mover antes de dar de alta.
    canAdmit:
      card.closedAt === null &&
      card.pipelineKind === "ADMISSION" &&
      person?.kind === "STUDENT" &&
      membership === null,
  };
}

/** A qué semestre y a qué comités se puede dar de alta. */
export async function loadAdmissionChoices(now: Date) {
  const [committees, term] = await Promise.all([listCommitteesForSelection(), getCurrentTerm(now)]);
  return { committees, term };
}

export async function loadNewCardChoices(q: string) {
  const [people, organizations, editions] = await Promise.all([
    q ? searchPeople(q) : [],
    listOrganizationOptions(),
    listEditionOptions(),
  ]);
  return { people, organizations, editions };
}
