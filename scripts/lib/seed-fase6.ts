import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { runCommand } from "@/db/tx";
import { createTemplate, updatePreferencesAs } from "@/modules/comms";
import { campaign, campaignRecipient, emailTemplate, message } from "@/modules/comms/schema";
import { form } from "@/modules/forms/schema";
import { answerSurveyAs, createSurveyInvites } from "@/modules/participation";
import { occasion } from "@/modules/participation/schema";
import { committee, segment } from "@/modules/people/schema";
import { appConfig } from "@/modules/system/schema";
import { logger } from "@/shared/log";
import { activeMembers, DAY, HOUR, requireSeedAdmin, seedAttendance } from "./seed-common";

// Datos sintéticos de la fase 6 (ADR-038): dos plantillas, una campaña enviada (mensajes por consola,
// una baja) y una programada, preferencias variadas, unos push registrados, el formulario de encuesta
// con calificación como encuesta por defecto y una ocasión cerrada de un comité con seis respuestas
// anónimas. Idempotente por slug, nombre o publicId; nunca corre en producción (lo verifica seed.ts).

type Member = Awaited<ReturnType<typeof activeMembers>>[number];

async function templateBySlug(
  db: Db,
  admin: string,
  input: Parameters<typeof createTemplate>[1] & { slug: string },
): Promise<string> {
  const [existing] = await db
    .select({ id: emailTemplate.id })
    .from(emailTemplate)
    .where(eq(emailTemplate.slug, input.slug))
    .limit(1);
  if (existing) return existing.id;
  // Un script no tiene request: el ADMIN de la semilla va sin IP.
  const { id } = await runCommand({ personId: admin, ip: null }, (ctx) =>
    createTemplate(ctx, input),
  );
  return id;
}

async function segmentByName(db: Db, admin: string, name: string): Promise<string> {
  const [existing] = await db
    .select({ id: segment.id })
    .from(segment)
    .where(eq(segment.name, name))
    .limit(1);
  if (existing) return existing.id;
  const [row] = await db
    .insert(segment)
    .values({ name, filter: { statuses: ["ACTIVE"] }, createdById: admin })
    .returning({ id: segment.id });
  if (!row) throw new Error("No se pudo crear el segmento");
  return row.id;
}

const WELCOME = {
  slug: "bienvenida-semestre",
  name: "Bienvenida al semestre",
  subject: "¡Arrancamos {semestre}!",
  body: [
    "Hola **{nombre}**, ¡qué bueno tenerte este semestre!",
    "",
    "Este {semestre} estás en {comités}. En Mi OE encontrás tu agenda, tus GH Points y las convocatorias abiertas.",
    "",
    "[Entrar a Mi OE]({url})",
    "",
    "¡OE OE OE!",
  ].join("\n"),
};

const ASSEMBLY_REMINDER = {
  slug: "recordatorio-asamblea",
  name: "Recordatorio de asamblea",
  subject: "Asamblea ordinaria: te esperamos",
  body: [
    "Hola **{nombre}**,",
    "",
    "Esta semana tenemos asamblea ordinaria. Revisá la hora y el lugar en tu agenda de Mi OE.",
    "",
    "[Ver mi agenda]({url})",
  ].join("\n"),
};

async function campaignExists(db: Db, name: string): Promise<boolean> {
  const rows = await db
    .select({ id: campaign.id })
    .from(campaign)
    .where(eq(campaign.name, name))
    .limit(1);
  return rows.length > 0;
}

type CampaignRefs = { templateId: string; segmentId: string; createdById: string };

// Campaña enviada hace dos días: un mensaje por consola por persona y una baja omitida.
async function seedSentCampaign(db: Db, refs: CampaignRefs, members: Member[]): Promise<void> {
  const name = "Bienvenida al semestre (enviada)";
  if (await campaignExists(db, name)) return;
  const startedAt = new Date(Date.now() - 2 * DAY);
  const optedOut = new Set(
    members.filter((who) => who.email.includes("oe.demo.04")).map((who) => who.id),
  );
  const [row] = await db
    .insert(campaign)
    .values({
      ...refs,
      name,
      status: "SENT",
      scheduledAt: startedAt,
      startedAt,
      finishedAt: new Date(startedAt.getTime() + 5 * 60_000),
      totalCount: members.length,
      sentCount: members.length - optedOut.size,
      failedCount: 0,
      skippedCount: optedOut.size,
    })
    .returning({ id: campaign.id });
  if (!row) throw new Error("No se pudo crear la campaña");
  for (const [index, who] of members.entries()) {
    const sentAt = new Date(startedAt.getTime() + index * 1_500);
    if (optedOut.has(who.id)) {
      await db.insert(campaignRecipient).values({
        campaignId: row.id,
        personId: who.id,
        status: "SKIPPED",
        skipReason: "OPTED_OUT",
      });
      continue;
    }
    const [sent] = await db
      .insert(message)
      .values({
        personId: who.id,
        channel: "EMAIL",
        kind: "CAMPAIGN",
        campaignId: row.id,
        subject: "¡Arrancamos 2026-2!",
        status: "SENT",
        provider: "console",
        dedupeKey: `campaign:${row.id}`,
        sentAt,
        createdAt: sentAt,
      })
      .returning({ id: message.id });
    await db.insert(campaignRecipient).values({
      campaignId: row.id,
      personId: who.id,
      status: "SENT",
      messageId: sent?.id ?? null,
      sentAt,
    });
  }
}

async function seedCampaigns(db: Db, admin: string, members: Member[]): Promise<void> {
  const welcomeId = await templateBySlug(db, admin, WELCOME);
  const reminderId = await templateBySlug(db, admin, ASSEMBLY_REMINDER);
  const segmentId = await segmentByName(db, admin, "Activos del semestre");
  await seedSentCampaign(db, { templateId: welcomeId, segmentId, createdById: admin }, members);

  // Campaña programada para dentro de tres días: el programado la arranca cuando llegue la hora.
  const name = "Recordatorio de asamblea (programada)";
  if (await campaignExists(db, name)) return;
  await db.insert(campaign).values({
    name,
    templateId: reminderId,
    segmentId,
    status: "SCHEDULED",
    scheduledAt: new Date(Date.now() + 3 * DAY),
    createdById: admin,
  });
}

async function seedPreferencesAndPushes(db: Db, members: Member[]): Promise<void> {
  const byEmail = (fragment: string) => members.find((who) => who.email.includes(fragment));
  const base = {
    emailCampaigns: true,
    pushAnnouncements: true,
    pushPoints: true,
    pushReminders: true,
    pushWordle: true,
    pushGamerStreak: false,
  };
  const variations: Array<[string, Partial<typeof base>]> = [
    ["oe.demo.04", { emailCampaigns: false }],
    ["oe.demo.07", { pushPoints: false }],
    ["oe.demo.08", { pushAnnouncements: false, pushReminders: false }],
    ["oe.demo.09", { pushWordle: false }],
  ];
  for (const [fragment, change] of variations) {
    const who = byEmail(fragment);
    if (!who) continue;
    // La semilla escribe a nombre de la persona de demostración y no tiene request: sin IP.
    await updatePreferencesAs({ personId: who.id, ip: null }, { ...base, ...change });
  }
  // Unos push ya registrados, para que Mensajes y la Persona 360 muestren los tres tipos.
  const pushes: Array<[string, "ANNOUNCEMENT" | "POINTS" | "REMINDER", string]> = [
    ["oe.demo.01", "ANNOUNCEMENT", "Nuevo anuncio: Convocatoria abierta"],
    ["oe.demo.01", "POINTS", "Sumaste 10 GH Points"],
    ["oe.demo.02", "REMINDER", "Hoy: Integración de prueba"],
  ];
  for (const [index, [fragment, kind, subject]] of pushes.entries()) {
    const who = byEmail(fragment);
    if (!who) continue;
    const sentAt = new Date(Date.now() - (index + 1) * 6 * HOUR);
    await db
      .insert(message)
      .values({
        personId: who.id,
        channel: "PUSH",
        kind,
        subject,
        status: "SENT",
        provider: "console",
        dedupeKey: `seed:push:${index}`,
        sentAt,
        createdAt: sentAt,
      })
      .onConflictDoNothing();
  }
}

const SURVEY_FIELDS = [
  { key: "calificacion", label: "¿Cómo estuvo la actividad?", type: "RATING", required: true },
  {
    key: "mejor",
    label: "¿Qué fue lo mejor?",
    type: "SELECT",
    required: false,
    options: ["La gente", "El contenido", "El lugar", "La comida"],
  },
  { key: "comentario", label: "¿Qué mejorarías?", type: "TEXTAREA", required: false },
];

const SURVEY_ANSWERS = [
  { calificacion: "5", mejor: "La gente", comentario: "Más tiempo para conversar" },
  { calificacion: "4", mejor: "El contenido", comentario: "Que haya más cupos" },
  { calificacion: "5", mejor: "La gente", comentario: "Todo muy bien organizado" },
  { calificacion: "3", mejor: "El lugar", comentario: "Empezar más temprano" },
  { calificacion: "4", mejor: "La gente", comentario: "Repetirla el próximo semestre" },
  { calificacion: "5", mejor: "La comida", comentario: "Más actividades al aire libre" },
];

/** El formulario de encuesta con calificación, que queda como encuesta por defecto. */
async function seedSurveyForm(db: Db, admin: string): Promise<string> {
  const values = {
    slug: "encuesta-actividad",
    title: "Encuesta de la actividad",
    description: "",
    audience: "MEMBERS" as const,
    status: "OPEN" as const,
    consentRequired: false,
    fields: SURVEY_FIELDS,
    actions: { createPerson: false },
    createdById: admin,
  };
  const [formRow] = await db
    .insert(form)
    .values(values)
    .onConflictDoUpdate({
      target: form.slug,
      set: { title: values.title, fields: values.fields, status: "OPEN" },
    })
    .returning({ id: form.id });
  if (!formRow) throw new Error("No se pudo crear el formulario de encuesta");
  await db
    .insert(appConfig)
    .values({ key: "survey.defaultFormId", value: formRow.id, updatedById: admin })
    .onConflictDoUpdate({ target: appConfig.key, set: { value: formRow.id } });
  return formRow.id;
}

async function seedSurveyedOccasion(db: Db, admin: string, termId: string, members: Member[]) {
  const formId = await seedSurveyForm(db, admin);
  const [firstCommittee] = await db
    .select({ id: committee.id })
    .from(committee)
    .orderBy(asc(committee.slug))
    .limit(1);
  const now = Date.now();
  const hours = (n: number) => new Date(now + n * HOUR);
  const occasionValues = {
    publicId: "demo000006",
    termId,
    title: "Salida de integración de prueba (cerrada, con encuesta)",
    category: "INTEGRATION" as const,
    location: "Parque Arví",
    points: 10,
    approval: "AUTO" as const,
    status: "CLOSED" as const,
    startsAt: hours(-24 * 3),
    checkInOpensAt: hours(-24 * 3 - 1),
    checkInClosesAt: hours(-24 * 3 + 5),
    closedAt: hours(-24 * 3 + 6),
    committeeId: firstCommittee?.id ?? null,
    surveyFormId: formId,
    createdById: admin,
  };
  const [closed] = await db
    .insert(occasion)
    .values(occasionValues)
    .onConflictDoUpdate({ target: occasion.publicId, set: occasionValues })
    .returning({ id: occasion.id });
  if (!closed) throw new Error("No se pudo crear la ocasión con encuesta");
  await seedAttendance(
    db,
    { ...occasionValues, id: closed.id },
    termId,
    members.slice(2, 10).map((who, index) => ({
      personId: who.id,
      source: index % 2 === 0 ? "SELF_QR" : "HOST",
      at: hours(-24 * 3 + index / 4),
    })),
  );
  return closed.id;
}

/** Invitaciones para los asistentes y seis respuestas anónimas: suficientes para ver los textos. */
async function seedSurveyAnswers(occasionId: string): Promise<void> {
  const { created } = await createSurveyInvites(occasionId);
  for (const [index, answers] of SURVEY_ANSWERS.entries()) {
    const invite = created[index];
    if (!invite) break;
    // Sin IP: la semilla no tiene request y la encuesta es anónima por diseño (ADR-082).
    const actor = { personId: invite.personId, ip: null };
    const result = await answerSurveyAs(actor, invite.token, answers);
    if (!result.ok) logger.warn({ result }, "respuesta de encuesta sintética rechazada");
  }
}

export async function seedFase6(db: Db, termId: string): Promise<void> {
  const admin = await requireSeedAdmin(db);
  const members = await activeMembers(db);
  await seedPreferencesAndPushes(db, members);
  await seedCampaigns(db, admin, members);
  await seedSurveyAnswers(await seedSurveyedOccasion(db, admin, termId, members));
  logger.info({ members: members.length }, "seed de la fase 6 aplicado");
}
