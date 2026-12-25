import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listSubmissions } from "@/modules/forms";
import { competition, competitionAnnouncement, competitionBase, competitionTeam } from "../schema";

// Lecturas de The Games para el área de administración y la vitrina. Quién puede leer qué lo decide
// src/app; aquí no hay datos personales salvo el nombre del personal asignado y el nombre y el
// celular de los capitanes (ADR-095).

/** La clave del campo del formulario de inscripción que lleva el nombre del equipo. */
export const TEAM_NAME_FIELD = "equipo";

export type CompetitionRow = typeof competition.$inferSelect;

export async function getCompetition(id: string): Promise<CompetitionRow | null> {
  const [row] = await getDb().select().from(competition).where(eq(competition.id, id)).limit(1);
  return row ?? null;
}

export async function getCompetitionBySlug(slug: string): Promise<CompetitionRow | null> {
  const [row] = await getDb().select().from(competition).where(eq(competition.slug, slug)).limit(1);
  return row ?? null;
}

export async function listCompetitions(): Promise<CompetitionRow[]> {
  return getDb().select().from(competition).orderBy(desc(competition.createdAt));
}

export interface TeamRow {
  id: string;
  number: number;
  name: string;
  color: string | null;
  status: (typeof competitionTeam.$inferSelect)["status"];
  submissionId: string | null;
  hasCode: boolean;
  codeLocked: boolean;
  /** La versión de las instrucciones del hub que aceptó el equipo, y cuándo (ADR-099). */
  hubTermsVersion: number | null;
  hubTermsAcceptedAt: Date | null;
}

export async function listTeams(competitionId: string, now = new Date()): Promise<TeamRow[]> {
  const rows = await getDb()
    .select()
    .from(competitionTeam)
    .where(eq(competitionTeam.competitionId, competitionId))
    .orderBy(asc(competitionTeam.number));
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    name: row.name,
    color: row.color,
    status: row.status,
    submissionId: row.submissionId,
    hasCode: row.codeHash !== null,
    codeLocked: row.codeLockedUntil !== null && row.codeLockedUntil > now,
    hubTermsVersion: row.hubTermsVersion,
    hubTermsAcceptedAt: row.hubTermsAcceptedAt,
  }));
}

export interface RegistrationCandidate {
  submissionId: string;
  teamName: string;
  createdAt: Date;
  teamId: string | null;
}

/** Las respuestas del formulario de inscripción con el nombre del equipo y si ya tienen equipo. Sin
 *  correos ni nombres de personas: eso se consulta en el formulario, que es de ADMIN. */
export async function listRegistrationCandidates(
  competitionId: string,
): Promise<RegistrationCandidate[]> {
  const row = await getCompetition(competitionId);
  if (!row?.registrationFormId) return [];
  const { rows } = await listSubmissions({
    formId: row.registrationFormId,
    q: "",
    page: 1,
    pageSize: 500,
  });
  const linked = await getDb()
    .select({ id: competitionTeam.id, submissionId: competitionTeam.submissionId })
    .from(competitionTeam)
    .where(eq(competitionTeam.competitionId, competitionId));
  const bySubmission = new Map(linked.map((team) => [team.submissionId, team.id]));
  return rows.map((submission) => {
    const answer = submission.answers[TEAM_NAME_FIELD];
    return {
      submissionId: submission.id,
      teamName: typeof answer === "string" ? answer.trim() : "",
      createdAt: submission.createdAt,
      teamId: bySubmission.get(submission.id) ?? null,
    };
  });
}

export type BaseRow = typeof competitionBase.$inferSelect;

export async function listBases(competitionId: string): Promise<BaseRow[]> {
  return getDb()
    .select()
    .from(competitionBase)
    .where(eq(competitionBase.competitionId, competitionId))
    .orderBy(asc(competitionBase.day), asc(competitionBase.orderIndex));
}

export type AnnouncementRow = typeof competitionAnnouncement.$inferSelect;

export async function listAnnouncements(
  competitionId: string,
  onlyActive = false,
): Promise<AnnouncementRow[]> {
  return getDb()
    .select()
    .from(competitionAnnouncement)
    .where(
      and(
        eq(competitionAnnouncement.competitionId, competitionId),
        onlyActive ? eq(competitionAnnouncement.active, true) : undefined,
      ),
    )
    .orderBy(desc(competitionAnnouncement.createdAt));
}
