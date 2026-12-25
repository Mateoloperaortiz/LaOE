import { sortTodo, type TodoItem } from "@/app/_lib/todo-items";
import { hasWeeklyAvailability } from "@/modules/availability";
import { listMyEntries, listOpenCalls, listRequestsByPerson } from "@/modules/crm";
import { listMyLiveReservations } from "@/modules/inventory";
import {
  listChallengesForMember,
  listPendingSurveys,
  listPendingVotes,
} from "@/modules/participation";
import { getPersonRecord } from "@/modules/people";
import { listGroupIdsOf, listGroupRefs } from "@/modules/permanence";
import { DAY_MS } from "@/shared/lib/dates-pure";

// «Te toca» de «Hoy» (ADR-160): lo pendiente de varios módulos en una sola lista. Los pasos de
// bienvenida no están aquí: se marcan en la misma página, con su botón.

export async function loadTodo(
  personId: string,
  termId: string | null,
  participationAllowed: boolean,
): Promise<TodoItem[]> {
  const now = new Date();
  const items = await Promise.all([
    ...(participationAllowed && termId !== null
      ? [
          evidenceItems(personId, termId, now),
          availabilityItems(personId, termId),
          callItems(personId, termId, now),
        ]
      : []),
    requestItems(personId),
    ...(participationAllowed
      ? [
          surveyItems(personId, now),
          voteItems(personId, now),
          cardItems(personId),
          reservationItems(personId, now),
        ]
      : []),
  ]);
  return sortTodo(items.flat());
}

/** Los retos de evidencia abiertos que todavía no entregó. */
async function evidenceItems(personId: string, termId: string, now: Date): Promise<TodoItem[]> {
  const challenges = await listChallengesForMember(personId, termId, now);
  return challenges
    .filter(
      (item) => item.kind === "EVIDENCE" && item.state === "OPEN" && item.status === "AVAILABLE",
    )
    .map((item) => ({
      id: `reto-${item.id}`,
      kind: "evidence",
      subject: item.title,
      href: `/app/gh-points/retos/${item.id}`,
      due: item.closesAt,
    }));
}

/** La disponibilidad de la semana, mientras no la haya marcado en el término. */
async function availabilityItems(personId: string, termId: string): Promise<TodoItem[]> {
  if (await hasWeeklyAvailability(personId, termId)) return [];
  return [
    {
      id: "disponibilidad",
      kind: "availability",
      subject: "",
      href: "/app/disponibilidad",
      due: null,
    },
  ];
}

/** Las convocatorias abiertas de grupos donde no está ni se postuló. */
async function callItems(personId: string, termId: string, now: Date): Promise<TodoItem[]> {
  const [openCalls, entries, myGroups] = await Promise.all([
    listOpenCalls(termId, now),
    listMyEntries(personId),
    listGroupIdsOf(personId),
  ]);
  const applied = new Set(entries.map((entry) => entry.callId));
  const inGroup = new Set(myGroups);
  const calls = openCalls.filter((call) => !applied.has(call.id) && !inGroup.has(call.groupId));
  const groups = await listGroupRefs(calls.map((call) => call.groupId));
  return calls.map((call) => ({
    id: `convocatoria-${call.id}`,
    kind: "call",
    subject: groups.get(call.groupId)?.name ?? call.title,
    href: "/app/convocatorias",
    due: call.closesAt,
  }));
}

/** Sus solicitudes que siguen en revisión. */
async function requestItems(personId: string): Promise<TodoItem[]> {
  const requests = await listRequestsByPerson(personId);
  return requests
    .filter((request) => request.status === "PENDING")
    .map((request) => ({
      id: `solicitud-${request.id}`,
      kind: "request",
      subject: request.kindLabel,
      href: "/app/solicitudes",
      due: null,
    }));
}

/** Las encuestas que todavía puede responder, abiertas por su id con la sesión (ADR-174). */
async function surveyItems(personId: string, now: Date): Promise<TodoItem[]> {
  const surveys = await listPendingSurveys(personId, now);
  return surveys.map((survey) => ({
    id: `encuesta-${survey.inviteId}`,
    kind: "survey",
    subject: survey.occasionTitle,
    href: `/app/encuestas/${survey.inviteId}`,
    due: survey.due,
  }));
}

/** Una votación abierta en una asamblea donde está presente (ADR-180): vence ya, así va de primera. */
async function voteItems(personId: string, now: Date): Promise<TodoItem[]> {
  const votes = await listPendingVotes(personId);
  return votes.map((vote) => ({
    id: `votacion-${vote.occasionId}`,
    kind: "vote",
    subject: vote.occasionTitle,
    href: `/app/asamblea/${vote.occasionId}`,
    due: now,
  }));
}

/** El UID del carnet: sin registrarlo no puede retirar materiales del inventario (ADR-150). */
async function cardItems(personId: string): Promise<TodoItem[]> {
  const person = await getPersonRecord(personId);
  if (!person || person.cardUid) return [];
  return [{ id: "carnet", kind: "card", subject: "", href: "/app/ajustes#cardUid", due: null }];
}

/** Lo que le toca recoger o devolver en las próximas 24 horas, y lo que ya se venció (ADR-191). */
async function reservationItems(personId: string, now: Date): Promise<TodoItem[]> {
  const soon = now.getTime() + DAY_MS;
  const reservations = await listMyLiveReservations(personId);
  const pickups = reservations
    .filter((row) => row.status === "CONFIRMED" && row.startsAt.getTime() <= soon)
    .map(
      (row): TodoItem => ({
        id: `recoger-${row.id}`,
        kind: "pickup",
        subject: row.scopeLabel,
        href: "/app/inventario",
        due: row.startsAt,
      }),
    );
  const returns = reservations
    .filter((row) => row.status === "OUT" && row.endsAt.getTime() <= soon)
    .map(
      (row): TodoItem => ({
        id: `devolver-${row.id}`,
        kind: "return",
        subject: row.scopeLabel,
        href: "/app/inventario",
        due: row.endsAt,
      }),
    );
  return [...pickups, ...returns];
}
