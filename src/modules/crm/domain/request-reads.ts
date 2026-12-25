import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { filterBy } from "@/db/filters";
import { type Page, type PageRequest, readPage } from "@/db/rows";
import { getOccasionsByIds, listOccasionsForTerm } from "@/modules/participation";
import { getPeopleByIds, listCommitteesByIds } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { isRecordId } from "@/shared/lib/record-id";
import { request } from "../schema";
import {
  EXCUSE_CAUSES,
  REQUEST_KINDS,
  REQUEST_PAYLOAD_SCHEMAS,
  REQUEST_STATUSES,
  type RequestKind,
  type RequestStatus,
} from "./requests-pure";

// Lecturas de las solicitudes, con el resumen que se muestra de cada una; los comandos, en requests.ts.

export type RequestRecord = typeof request.$inferSelect;

export interface RequestView extends RequestRecord {
  personName: string;
  personEmail: string;
  kindLabel: string;
  statusLabel: string;
  /** Resumen legible del payload (T-1010 a T-1012). */
  detail: string;
  /** El motivo de quien pide; `reason` es el de quien decide. */
  statedReason: string | null;
  evidence: string | null;
  /** La persona marcó su excusa como tardía; si pasó el plazo lo comprueba el comando al decidir. */
  markedLate: boolean;
  decidedByName: string | null;
}

export function requestKindLabel(kind: RequestKind): string {
  return tLabels("T-894", REQUEST_KINDS)[kind] ?? kind;
}

export function requestStatusLabel(status: RequestStatus): string {
  return tLabels("T-876", REQUEST_STATUSES)[status] ?? status;
}

/** Causal del Anexo 1 en el orden de T-2215 (ADR-060). */
export function excuseCauseLabel(cause: string): string {
  const causes: Readonly<Record<string, string>> = tLabels("T-2215", EXCUSE_CAUSES);
  return causes[cause] ?? cause;
}

export async function findOccasion(id: string | null) {
  return id ? (await getOccasionsByIds([id])).get(id) : undefined;
}

async function describeExcuse(payload: unknown, occasionId: string | null): Promise<string> {
  const parsed = REQUEST_PAYLOAD_SCHEMAS.EXCUSE.safeParse(payload);
  const occasion = await findOccasion(occasionId);
  return t("T-2216", {
    ocasión: occasion?.title ?? "",
    causal: parsed.success ? excuseCauseLabel(parsed.data.cause) : t("T-1015"),
  });
}

function describeLeave(payload: unknown): string {
  const parsed = REQUEST_PAYLOAD_SCHEMAS.LEAVE.safeParse(payload);
  const [withDate, withoutDate] = tList("T-1010");
  return parsed.success ? withDate.replace("{fecha}", formatDay(parsed.data.until)) : withoutDate;
}

async function describeTransfer(payload: unknown): Promise<string> {
  const parsed = REQUEST_PAYLOAD_SCHEMAS.TRANSFER.safeParse(payload);
  const leaving = parsed.success ? parsed.data.leaveCommitteeIds : [];
  const joining = parsed.success ? parsed.data.joinCommitteeIds : [];
  const committees = await listCommitteesByIds([...leaving, ...joining]);
  const nameById = new Map(committees.map((row) => [row.id, row.name]));
  const names = (ids: string[]) =>
    ids.map((id) => nameById.get(id) ?? id).join(", ") || t("T-1015");
  return t("T-1011", { deja: names(leaving), entra: names(joining) });
}

async function describe(row: RequestRecord): Promise<string> {
  switch (row.kind) {
    case "EXCUSE":
      return describeExcuse(row.payload, row.occasionId);
    case "LEAVE":
      return describeLeave(row.payload);
    case "RESIGNATION":
      return t("T-1012");
    case "TRANSFER":
      return describeTransfer(row.payload);
  }
}

/** Campo por campo: una solicitud vieja que ya no cumple el esquema conserva lo que escribió la persona. */
function statedIn({ reason, evidence, lateSubmission }: RequestRecord["payload"]) {
  return {
    statedReason: typeof reason === "string" ? reason : null,
    evidence: typeof evidence === "string" && evidence ? evidence : null,
    markedLate: lateSubmission === true,
  };
}

async function toViews(rows: RequestRecord[]): Promise<RequestView[]> {
  const people = await getPeopleByIds(rows.flatMap((row) => [row.personId, row.decidedById]));
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      personName: people.get(row.personId)?.fullName ?? "",
      personEmail: people.get(row.personId)?.email ?? "",
      kindLabel: requestKindLabel(row.kind),
      statusLabel: requestStatusLabel(row.status),
      detail: await describe(row),
      ...statedIn(row.payload),
      decidedByName: row.decidedById ? (people.get(row.decidedById)?.fullName ?? null) : null,
    })),
  );
}

interface RequestListParams extends PageRequest {
  status?: string | undefined;
  kind?: string | undefined;
  personId?: string | undefined;
  /** La Mesa lee primero las más viejas (ADR-159); la bandeja, las más recientes. */
  order?: "newest" | "oldest" | undefined;
}

export async function listRequests(params: RequestListParams): Promise<Page<RequestView>> {
  const where = and(
    filterBy(request.status, params.status),
    filterBy(request.kind, params.kind),
    filterBy(request.personId, params.personId),
  );
  const db = getDb();
  const { rows, total } = await readPage(
    params,
    db
      .select()
      .from(request)
      .where(where)
      .orderBy(params.order === "oldest" ? asc(request.createdAt) : desc(request.createdAt)),
    db.$count(request, where),
  );
  return { rows: await toViews(rows), total };
}

export async function getRequest(id: string): Promise<RequestView | null> {
  const rows = await getDb().select().from(request).where(eq(request.id, id)).limit(1);
  return (await toViews(rows))[0] ?? null;
}

async function getRequestByTask(taskId: string): Promise<RequestView | null> {
  const rows = await getDb().select().from(request).where(eq(request.taskId, taskId)).limit(1);
  return (await toViews(rows))[0] ?? null;
}

/** La solicitud que abre la URL de la bandeja: por su id o por el de su tarea. */
export async function findRequest(requestId: string, taskId: string): Promise<RequestView | null> {
  if (isRecordId(requestId)) return getRequest(requestId);
  return isRecordId(taskId) ? getRequestByTask(taskId) : null;
}

/** Las solicitudes de una persona, de la más reciente a la más vieja (Mi OE y Persona 360). */
export async function listRequestsByPerson(personId: string): Promise<RequestView[]> {
  const rows = await getDb()
    .select()
    .from(request)
    .where(eq(request.personId, personId))
    .orderBy(desc(request.createdAt));
  return toViews(rows);
}

export async function countPendingRequests(): Promise<number> {
  return getDb().$count(request, eq(request.status, "PENDING"));
}

// Excusas por comité: quien tiene PERMANENCE en el comité decide las excusas sobre las ocasiones de
// ese comité; la comprobación de la capacidad la hace la acción.

/** Excusas pendientes sobre ocasiones de un comité en un término, de la más reciente a la más vieja. */
export async function listPendingExcusesForCommittee(
  committeeId: string,
  termId: string,
): Promise<RequestView[]> {
  const occasionIds = (await listOccasionsForTerm(termId))
    .filter((row) => row.committeeId === committeeId)
    .map((row) => row.id);
  if (occasionIds.length === 0) {
    return [];
  }
  const rows = await getDb()
    .select()
    .from(request)
    .where(
      and(
        eq(request.kind, "EXCUSE"),
        eq(request.status, "PENDING"),
        inArray(request.occasionId, occasionIds),
      ),
    )
    .orderBy(desc(request.createdAt));
  return toViews(rows);
}
