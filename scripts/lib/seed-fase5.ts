import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { requestKindLabel, templateStages } from "@/modules/crm";
import {
  card,
  internalCall,
  internalCallEntry,
  organization,
  organizationContact,
  pipeline,
  pipelineStage,
  request,
  task,
} from "@/modules/crm/schema";
import { editionRegistration, form, formSubmission } from "@/modules/forms/schema";
import { person } from "@/modules/people/schema";
import { workGroup, workGroupMembership } from "@/modules/permanence/schema";
import { t, tList } from "@/shared/copy";
import { addBusinessDays } from "@/shared/lib/dates";
import {
  DAY,
  demoEditionId,
  demoEmail,
  HOUR,
  personByEmail,
  requireSeedAdmin,
} from "./seed-common";

// Datos sintéticos de la fase 5 (ADR-037): formularios, pipeline de admisión con tarjetas, organizaciones
// con contactos externos y un pipeline de patrocinio por edición, solicitudes y convocatorias. Todo
// "de prueba": correos oe.demo.*@eafit.edu.co para estudiantes y oe.demo.*@example.com para contactos
// externos. Idempotente por slug, nombre o título; nunca corre en producción (lo verifica seed.ts).

interface Stage {
  id: string;
  name: string;
  isWon: boolean;
  isLost: boolean;
}

interface Pipe {
  id: string;
  stages: Stage[];
}

type PersonRef = NonNullable<Awaited<ReturnType<typeof personByEmail>>>;

const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

const PROGRAMS = ["Ingeniería de Sistemas", "Derecho", "Diseño", "Economía"];

async function seedPipeline(
  db: Db,
  admin: string,
  name: string,
  kind: "ADMISSION" | "SPONSORSHIP",
  names: string[],
): Promise<Pipe> {
  const [found] = await db
    .select({ id: pipeline.id })
    .from(pipeline)
    .where(eq(pipeline.name, name))
    .limit(1);
  let pipelineId = found?.id;
  if (!pipelineId) {
    const [created] = await db
      .insert(pipeline)
      .values({ name, kind, createdById: admin })
      .returning({ id: pipeline.id });
    if (!created) throw new Error("No se pudo crear el pipeline");
    pipelineId = created.id;
    const stages = templateStages(kind, names).map((stage) => ({
      ...stage,
      pipelineId: created.id,
    }));
    await db.insert(pipelineStage).values(stages);
  }
  const stages = await db
    .select({
      id: pipelineStage.id,
      name: pipelineStage.name,
      isWon: pipelineStage.isWon,
      isLost: pipelineStage.isLost,
    })
    .from(pipelineStage)
    .where(eq(pipelineStage.pipelineId, pipelineId))
    .orderBy(pipelineStage.sortOrder);
  return { id: pipelineId, stages };
}

type FormSeed = Pick<typeof form.$inferInsert, "slug" | "title" | "description"> & {
  audience: "PUBLIC" | "MEMBERS";
  thanks?: string;
  fields: unknown[];
};

const HOW_THEY_HEARD = ["Redes sociales", "Un amigo", "Días EAFIT", "Otro"];

const APPLICATION_FORM: FormSeed = {
  slug: "postulacion",
  title: "Postulación a la OE (prueba)",
  description:
    "Formulario **sintético** de admisión: las preguntas reales las define GH (11-contenido-pendiente.md).",
  audience: "PUBLIC",
  thanks: "Recibimos tu postulación. Te escribimos al correo para la entrevista.",
  fields: [
    { key: "phone", label: "Celular", type: "PHONE", required: true },
    { key: "program", label: "Programa", type: "TEXT", required: true },
    {
      key: "motivacion",
      label: "¿Por qué querés entrar a la OE?",
      type: "TEXTAREA",
      required: true,
    },
    {
      key: "como_supiste",
      label: "¿Cómo supiste de la OE?",
      type: "SELECT",
      required: false,
      options: HOW_THEY_HEARD,
    },
  ],
};

const PROSPECT_FORM: FormSeed = {
  slug: "quiero-saber-mas",
  title: "Quiero saber más de la OE (prueba)",
  description: "Dejanos tu correo y te contamos cuándo abre la próxima convocatoria.",
  audience: "PUBLIC",
  fields: [
    {
      key: "interes",
      label: "¿Qué te interesa?",
      type: "MULTISELECT",
      required: false,
      options: ["Eventos", "Voluntariado", "Deporte", "Cultura"],
    },
  ],
};

const GAP_FORM: FormSeed = {
  slug: "gap-dias-eafit",
  title: "Disponibilidad para el GAP de Días EAFIT (prueba)",
  description: "Contanos en qué jornadas podés apoyar.",
  audience: "MEMBERS",
  fields: [
    {
      key: "disponibilidad",
      label: "Jornadas en las que podés estar",
      type: "MULTISELECT",
      required: true,
      options: ["Mañana", "Tarde", "Noche"],
    },
  ],
};

const REGISTRATION_FORM: FormSeed = {
  slug: "inscripcion-dias-eafit",
  title: "Inscripción a Días EAFIT (prueba)",
  description: "Inscribite a la edición de prueba desde Mi OE.",
  audience: "MEMBERS",
  fields: [
    {
      key: "turno",
      label: "Turno",
      type: "SELECT",
      required: true,
      options: ["Mañana", "Tarde"],
    },
    { key: "restricciones", label: "Restricciones alimentarias", type: "TEXTAREA" },
  ],
};

async function seedForm(
  db: Db,
  admin: string,
  input: FormSeed,
  actions: Record<string, unknown>,
): Promise<string> {
  const { title, fields } = input;
  const [row] = await db
    .insert(form)
    .values({ ...input, actions, status: "OPEN", createdById: admin })
    .onConflictDoUpdate({ target: form.slug, set: { title, fields, actions, status: "OPEN" } })
    .returning({ id: form.id });
  if (!row) throw new Error("No se pudo crear el formulario");
  return row.id;
}

async function seedSubmission(
  db: Db,
  formId: string,
  who: PersonRef,
  answers: Record<string, unknown>,
  days: number,
): Promise<string> {
  const [existing] = await db
    .select({ id: formSubmission.id })
    .from(formSubmission)
    .where(and(eq(formSubmission.formId, formId), eq(formSubmission.email, who.email)))
    .limit(1);
  if (existing) return existing.id;
  const at = daysAgo(days);
  const [row] = await db
    .insert(formSubmission)
    .values({
      formId,
      personId: who.id,
      email: who.email,
      firstName: who.firstName,
      lastName: who.lastName,
      answers,
      consentAcceptedAt: at,
      policyVersion: "prueba-v1",
      ip: "127.0.0.1",
      createdAt: at,
    })
    .returning({ id: formSubmission.id });
  if (!row) throw new Error("No se pudo crear la respuesta");
  return row.id;
}

async function upsertPerson(
  db: Db,
  input: Pick<PersonRef, "email" | "firstName" | "lastName"> & {
    kind: "STUDENT" | "EXTERNAL";
    stage: "PROSPECT" | "APPLICANT";
    program?: string;
  },
): Promise<PersonRef> {
  const [row] = await db
    .insert(person)
    .values({ ...input, source: "SEED" })
    .onConflictDoUpdate({ target: person.email, set: { firstName: input.firstName } })
    .returning({
      id: person.id,
      email: person.email,
      firstName: person.firstName,
      lastName: person.lastName,
    });
  if (!row) throw new Error("No se pudo crear la persona");
  return row;
}

/** Una tarjeta por persona u organización en cada pipeline. */
async function upsertCard(
  db: Db,
  pipe: Pipe,
  stage: Stage,
  subject: { personId: string } | { organizationId: string },
  values: Pick<
    typeof card.$inferInsert,
    "title" | "submissionId" | "editionId" | "ownerId" | "amount" | "fields"
  >,
  at: Date,
): Promise<void> {
  const [existing] = await db
    .select({ id: card.id })
    .from(card)
    .where(
      and(
        eq(card.pipelineId, pipe.id),
        "personId" in subject
          ? eq(card.personId, subject.personId)
          : eq(card.organizationId, subject.organizationId),
      ),
    )
    .limit(1);
  if (existing) return;
  await db.insert(card).values({
    ...subject,
    ...values,
    pipelineId: pipe.id,
    stageId: stage.id,
    enteredStageAt: at,
    closedAt: stage.isWon || stage.isLost ? at : null,
    createdAt: at,
  });
}

const APPLICANTS = [
  { firstName: "Valeria", lastName: "Zuluaga", stage: "recibida", days: 1 },
  { firstName: "Samuel", lastName: "Vélez", stage: "recibida", days: 2 },
  { firstName: "Laura", lastName: "Montoya", stage: "recibida", days: 4 },
  { firstName: "Andrés", lastName: "Correa", stage: "entrevista", days: 6 },
  { firstName: "Manuela", lastName: "Bedoya", stage: "entrevista", days: 8 },
  { firstName: "Santiago", lastName: "Ríos", stage: "admitida", days: 12 },
  { firstName: "Juliana", lastName: "Salazar", stage: "noAdmitida", days: 20 },
] as const;

// Dos que solo pidieron información.
const PROSPECTS = [
  { firstName: "Carolina", lastName: "Ochoa", interests: ["Eventos", "Voluntariado"] },
  { firstName: "Esteban", lastName: "Vargas", interests: ["Eventos"] },
];

// Postulantes sintéticos: respuesta al formulario público y tarjeta en el pipeline.
async function seedApplicants(db: Db, admin: string, admission: Pipe, formId: string) {
  const [recibida, entrevista, admitida, , noAdmitida] = admission.stages;
  if (!recibida || !entrevista || !admitida || !noAdmitida) throw new Error("faltan etapas");
  const stages = { recibida, entrevista, admitida, noAdmitida };
  for (const [index, { firstName, lastName, stage, days }] of APPLICANTS.entries()) {
    const n = index + 1;
    const program = PROGRAMS[n % 4] ?? "Derecho";
    const who = await upsertPerson(db, {
      email: `oe.demo.aspirante.0${n}@eafit.edu.co`,
      firstName,
      lastName,
      kind: "STUDENT",
      stage: "APPLICANT",
      program,
    });
    const answers = {
      phone: `300987650${n}`,
      program,
      motivacion:
        "Quiero aportar a los eventos de la universidad y conocer gente (dato sintético).",
      como_supiste: HOW_THEY_HEARD[n % 4],
    };
    const submissionId = await seedSubmission(db, formId, who, answers, days);
    await upsertCard(
      db,
      admission,
      stages[stage],
      { personId: who.id },
      {
        title: `${who.firstName} ${who.lastName}`,
        submissionId,
        ownerId: stage === "entrevista" ? admin : null,
      },
      daysAgo(days),
    );
  }
}

async function seedProspects(db: Db, formId: string) {
  for (const [index, { interests, ...name }] of PROSPECTS.entries()) {
    const n = index + 1;
    const who = await upsertPerson(db, {
      ...name,
      email: `oe.demo.prospecto.0${n}@eafit.edu.co`,
      kind: "STUDENT",
      stage: "PROSPECT",
    });
    await seedSubmission(db, formId, who, { interes: interests }, n * 3);
  }
}

// Inscritos sintéticos a la edición de prueba de Días EAFIT desde el formulario de miembros.
async function seedRegistrations(db: Db, formId: string, editionId: string): Promise<void> {
  for (const n of [1, 4, 8, 15, 19]) {
    const who = await personByEmail(db, demoEmail(n));
    if (!who) continue;
    const submissionId = await seedSubmission(
      db,
      formId,
      who,
      { turno: n % 2 === 0 ? "Mañana" : "Tarde", restricciones: "" },
      n % 5,
    );
    await db
      .insert(editionRegistration)
      .values({ editionId, personId: who.id, submissionId })
      .onConflictDoNothing();
  }
}

const ORGANIZATIONS = [
  {
    name: "Empresa de prueba S.A.S.",
    kind: "COMPANY",
    website: "https://example.com",
    notes: "Aliado **sintético** para revisar el detalle de una organización en local.",
    contacts: [
      { n: 1, firstName: "Patricia", lastName: "Gómez", role: "Gerente de mercadeo" },
      { n: 2, firstName: "Jorge", lastName: "Álvarez", role: "Analista" },
    ],
    stage: "negociacion",
    amount: 2_500_000,
    fields: { counterpart: "Logo en la camiseta y mención en redes" },
    days: 5,
  },
  {
    name: "Unidad EAFIT de prueba",
    kind: "EAFIT_UNIT",
    website: null,
    notes: "Dependencia de la universidad, sintética.",
    contacts: [{ n: 3, firstName: "Marta", lastName: "Suárez", role: "Coordinadora" }],
    stage: "cerrado",
    amount: 800_000,
    fields: { counterpart: "Préstamo del auditorio" },
    days: 15,
  },
  {
    name: "Grupo estudiantil de prueba",
    kind: "STUDENT_GROUP",
    website: null,
    notes: "",
    contacts: [{ n: 4, firstName: "Diego", lastName: "Pérez", role: "Representante" }],
    stage: "contacto",
    amount: null,
    fields: {},
    days: 1,
  },
] as const;

// Organizaciones aliadas de prueba con contactos externos y tarjetas de patrocinio por edición.
async function seedOrganizations(
  db: Db,
  admin: string,
  sponsorship: Pipe,
  editionId: string | null,
): Promise<void> {
  const [contacto, propuesta, negociacion, cerrado] = sponsorship.stages;
  if (!contacto || !propuesta || !negociacion || !cerrado) throw new Error("faltan etapas");
  const stages = { contacto, negociacion, cerrado };
  for (const item of ORGANIZATIONS) {
    const [found] = await db
      .select({ id: organization.id })
      .from(organization)
      .where(sql`lower(${organization.name}) = lower(${item.name})`)
      .limit(1);
    const [own] = found
      ? [found]
      : await db
          .insert(organization)
          .values({
            name: item.name,
            kind: item.kind,
            website: item.website,
            notes: item.notes,
            createdById: admin,
          })
          .returning({ id: organization.id });
    if (!own) continue;
    for (const [index, { n, role, ...name }] of item.contacts.entries()) {
      const who = await upsertPerson(db, {
        ...name,
        email: `oe.demo.aliado.0${n}@example.com`,
        kind: "EXTERNAL",
        stage: "PROSPECT",
      });
      await db
        .insert(organizationContact)
        .values({ organizationId: own.id, personId: who.id, role, isPrimary: index === 0 })
        .onConflictDoNothing();
    }
    await upsertCard(
      db,
      sponsorship,
      stages[item.stage],
      { organizationId: own.id },
      {
        title: editionId ? `${item.name} · Días EAFIT` : item.name,
        editionId,
        ownerId: admin,
        amount: item.amount,
        fields: item.fields,
      },
      daysAgo(item.days),
    );
  }
}

// Tareas sintéticas para el tablero: una del admin sobre la empresa aliada y una vencida de otra persona
// sobre un postulante en entrevista.
async function seedTasks(db: Db, admin: string): Promise<void> {
  const [company] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.name, "Empresa de prueba S.A.S."))
    .limit(1);
  const applicant = await personByEmail(db, "oe.demo.aspirante.04@eafit.edu.co");
  const vpGh = await personByEmail(db, demoEmail(2));
  const rows = [
    {
      title: "Enviar la propuesta de patrocinio (prueba)",
      assigneeId: admin,
      dueInDays: 2,
      personId: null,
      organizationId: company?.id ?? null,
    },
    {
      title: "Agendar la entrevista (prueba)",
      assigneeId: vpGh?.id ?? null,
      dueInDays: -3,
      personId: applicant?.id ?? null,
      organizationId: null,
    },
  ];
  for (const { dueInDays, ...values } of rows) {
    if (!values.personId && !values.organizationId) continue;
    const [existing] = await db
      .select({ id: task.id })
      .from(task)
      .where(eq(task.title, values.title))
      .limit(1);
    if (existing) continue;
    await db
      .insert(task)
      .values({ ...values, kind: "GENERAL", dueAt: daysAgo(-dueInDays), createdById: admin });
  }
}

// Una licencia pendiente (con su tarea sin asignar) y una aprobada por el admin.
async function seedRequests(db: Db, admin: string, termId: string): Promise<void> {
  const rows = [
    { n: 12, done: false, days: 1 },
    { n: 7, done: true, days: 20 },
  ];
  for (const { n, done, days } of rows) {
    const who = await personByEmail(db, demoEmail(n));
    if (!who) continue;
    const [existing] = await db
      .select({ id: request.id })
      .from(request)
      .where(and(eq(request.personId, who.id), eq(request.kind, "LEAVE")))
      .limit(1);
    if (existing) continue;
    const at = daysAgo(days);
    const decidedAt = done ? new Date(at.getTime() + 2 * DAY) : null;
    const decidedById = done ? admin : null;
    const [opened] = await db
      .insert(task)
      .values({
        title: t("T-1009", {
          nombre: `${who.firstName} ${who.lastName}`.trim(),
          tipo: requestKindLabel("LEAVE"),
        }),
        kind: "REQUEST",
        personId: who.id,
        createdById: who.id,
        dueAt: addBusinessDays(at, 5),
        status: done ? "DONE" : "OPEN",
        completedAt: decidedAt,
        completedById: decidedById,
        createdAt: at,
      })
      .returning({ id: task.id });
    await db.insert(request).values({
      personId: who.id,
      kind: "LEAVE",
      termId,
      payload: {
        reason: "Intercambio académico este semestre (dato sintético)",
        until: "2026-12-05",
      },
      status: done ? "APPROVED" : "PENDING",
      taskId: opened?.id ?? null,
      decidedById,
      decidedAt,
      createdAt: at,
    });
  }
}

// Dos convocatorias abiertas: una por orden de llegada con cupo (y lista de espera) y una manual con formulario.
const CALLS: Array<{
  title: string;
  group: string;
  withForm: boolean;
  selection: "FIRST_COME" | "MANUAL";
  capacity: number | null;
  entries: Array<[number, "APPLIED" | "ACCEPTED" | "WAITLISTED"]>;
}> = [
  {
    title: "Convocatoria GT Inventiva (prueba)",
    group: "GT Inventiva 2026-2",
    withForm: false,
    selection: "FIRST_COME",
    capacity: 2,
    entries: [
      [20, "ACCEPTED"],
      [24, "ACCEPTED"],
      [25, "WAITLISTED"],
    ],
  },
  {
    title: "Convocatoria GAP Días EAFIT (prueba)",
    group: "GAP Días EAFIT",
    withForm: true,
    selection: "MANUAL",
    capacity: null,
    entries: [
      [27, "APPLIED"],
      [29, "APPLIED"],
    ],
  },
];
type CallSeed = (typeof CALLS)[number];

async function seedCall(
  db: Db,
  admin: string,
  termId: string,
  item: CallSeed,
  formId: string | null,
): Promise<{ id: string; groupId: string } | null> {
  const [group] = await db
    .select({ id: workGroup.id })
    .from(workGroup)
    .where(and(eq(workGroup.termId, termId), eq(workGroup.name, item.group)))
    .limit(1);
  if (!group) return null;
  const [found] = await db
    .select({ id: internalCall.id })
    .from(internalCall)
    .where(eq(internalCall.title, item.title))
    .limit(1);
  const [own] = found
    ? [found]
    : await db
        .insert(internalCall)
        .values({
          termId,
          groupId: group.id,
          formId,
          title: item.title,
          description:
            "Convocatoria **sintética** para revisar Mi OE y el admin en local; el cupo y las fechas no son datos de la OE.",
          opensAt: daysAgo(1),
          closesAt: daysAgo(-14),
          capacity: item.capacity,
          selection: item.selection,
          status: "OPEN",
          createdById: admin,
        })
        .returning({ id: internalCall.id });
  return own ? { id: own.id, groupId: group.id } : null;
}

async function seedCalls(db: Db, admin: string, termId: string, gapFormId: string): Promise<void> {
  for (const item of CALLS) {
    const formId = item.withForm ? gapFormId : null;
    const call = await seedCall(db, admin, termId, item, formId);
    if (!call) continue;
    for (const [index, [n, status]] of item.entries.entries()) {
      const who = await personByEmail(db, demoEmail(n));
      if (!who) continue;
      const at = new Date(Date.now() - (item.entries.length - index) * HOUR);
      const answers = { disponibilidad: n % 2 === 0 ? ["Mañana"] : ["Mañana", "Tarde"] };
      const submissionId = formId ? await seedSubmission(db, formId, who, answers, 0) : null;
      await db
        .insert(internalCallEntry)
        .values({
          callId: call.id,
          personId: who.id,
          submissionId,
          status,
          decidedAt: status === "APPLIED" ? null : at,
          createdAt: at,
        })
        .onConflictDoNothing();
      if (status === "ACCEPTED") {
        // Lo que haría el handler de permanence al drenar el outbox.
        await db
          .insert(workGroupMembership)
          .values({ groupId: call.groupId, personId: who.id })
          .onConflictDoNothing();
      }
    }
  }
}

/** Siembra todo lo de la fase 5; espera personas, comités, grupos, ediciones y el admin ya sembrados. */
export async function seedFase5(db: Db, termId: string): Promise<void> {
  const admin = await requireSeedAdmin(db);
  const editionId = await demoEditionId(db);

  const admission = await seedPipeline(db, admin, "Admisión 2026-2", "ADMISSION", tList("T-965"));
  const sponsorship = await seedPipeline(
    db,
    admin,
    "Patrocinios Días EAFIT (prueba)",
    "SPONSORSHIP",
    tList("T-966"),
  );

  const applicationForm = await seedForm(db, admin, APPLICATION_FORM, {
    createPerson: true,
    pipelineId: admission.id,
    tagIds: [],
  });
  const prospectForm = await seedForm(db, admin, PROSPECT_FORM, { createPerson: true, tagIds: [] });
  const gapForm = await seedForm(db, admin, GAP_FORM, { createPerson: false, tagIds: [] });

  await seedApplicants(db, admin, admission, applicationForm);
  await seedProspects(db, prospectForm);
  if (editionId) {
    const actions = { createPerson: true, editionId, tagIds: [] };
    const registrationForm = await seedForm(db, admin, REGISTRATION_FORM, actions);
    await seedRegistrations(db, registrationForm, editionId);
  }
  await seedOrganizations(db, admin, sponsorship, editionId);
  await seedTasks(db, admin);
  await seedRequests(db, admin, termId);
  await seedCalls(db, admin, termId, gapForm);
}
