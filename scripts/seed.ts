import { and, count, eq, sql } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { permanenceRecompute } from "@/domain-events/permanence";
import { getEnv } from "@/env";
import { announcement } from "@/modules/content/schema";
import { recognition } from "@/modules/crm/schema";
import { editionCommittee, event, eventEdition } from "@/modules/events/schema";
import { permission } from "@/modules/identity/schema";
import { occasion } from "@/modules/participation/schema";
import {
  appointment,
  committee,
  committeeMembership,
  committeeRoleAssignment,
  consent,
  membership,
  membershipTerm,
  person,
} from "@/modules/people/schema";
import {
  referenceCommitteeRules,
  referenceGeneralRules,
  ruleInputSchema,
} from "@/modules/permanence";
import {
  permanenceRule,
  workGroup,
  workGroupEvaluator,
  workGroupMembership,
} from "@/modules/permanence/schema";
import { appConfig } from "@/modules/system/schema";
import { pointSeparationPolicy, term } from "@/modules/terms/schema";
import { logger } from "@/shared/log";
import {
  ADMIN_EMAIL,
  activeMembers,
  DAY,
  demoEmail,
  HOUR,
  personByEmail,
  seedAttendance,
} from "./lib/seed-common";
import { seedGamification } from "./lib/seed-gamification";
import { seedPhase5 } from "./lib/seed-phase5";
import { seedPhase6 } from "./lib/seed-phase6";
import { seedTheGames } from "./lib/seed-the-games";

// Datos sintéticos para desarrollo y staging: nombres inventados, correos oe.demo.NN@eafit.edu.co,
// el catálogo real de comités por su sigla, publicados para ver el portal (el nombre oficial y la
// presentación los aporta la OE y en producción se publican desde el admin). Los tres desactivados
// se siembran sin nadie adentro (ADR-073). Idempotente. Nunca corre en producción.

const env = getEnv();
if (env.NODE_ENV === "production") {
  throw new Error("El seed no corre en producción");
}

const db = getDb();
const POLICY_VERSION = "prueba-v1";

const FIRST_NAMES = [
  "Ana",
  "Bruno",
  "Camila",
  "Daniel",
  "Elena",
  "Felipe",
  "Gabriela",
  "Hugo",
  "Isabela",
  "Julián",
  "Karen",
  "Luis",
  "Mariana",
  "Nicolás",
  "Olga",
  "Pablo",
  "Quena",
  "Rafael",
  "Sofía",
  "Tomás",
];
const LAST_NAMES = [
  "Arango",
  "Betancur",
  "Cadavid",
  "Duque",
  "Echeverri",
  "Franco",
  "Giraldo",
  "Henao",
  "Isaza",
  "Jaramillo",
  "Londoño",
  "Mesa",
  "Naranjo",
  "Ospina",
  "Palacio",
  "Quintero",
  "Restrepo",
  "Sierra",
  "Toro",
  "Uribe",
];
const PROGRAMS = [
  "Ingeniería de Sistemas",
  "Derecho",
  "Economía",
  "Administración",
  "Diseño",
  "Comunicación Social",
  "Ingeniería de Producción",
  "Psicología",
];

const PREVIOUS_TERM = {
  code: "2026-1",
  semester: 1,
  startsOn: "2026-01-19",
  endsOn: "2026-06-06",
};
const CURRENT_TERM = {
  code: "2026-2",
  semester: 2,
  startsOn: "2026-07-13",
  endsOn: "2026-12-05",
};

async function seedTerm(item: typeof CURRENT_TERM, firstSeparatedCode: string): Promise<string> {
  const [row] = await db
    .insert(term)
    .values({ ...item, gamePointsSeparated: item.code >= firstSeparatedCode })
    .onConflictDoUpdate({
      target: term.code,
      set: { startsOn: item.startsOn, endsOn: item.endsOn },
    })
    .returning({ id: term.id });
  if (!row) throw new Error("falta término");
  return row.id;
}

// Catálogo real de la OE: dieciocho comités activos y tres que la junta desactivó. El nombre
// provisional sigue siendo la sigla en mayúsculas (11-contenido-pendiente).
const COMMITTEES: Array<{ slug: string; deactivatedOn?: string }> = [
  { slug: "a3" },
  { slug: "agro" },
  { slug: "cas" },
  { slug: "ccp" },
  { slug: "cep" },
  { slug: "cigma" },
  { slug: "ciip" },
  { slug: "cimec" },
  { slug: "conexion" },
  { slug: "cpf" },
  { slug: "eco" },
  { slug: "epic" },
  { slug: "gemis" },
  { slug: "geo" },
  { slug: "hox" },
  { slug: "pixel" },
  { slug: "tda" },
  { slug: "vision" },
  { slug: "big", deactivatedOn: "2026-06-01" },
  { slug: "ius", deactivatedOn: "2026-06-30" },
  { slug: "sos", deactivatedOn: "2026-06-30" },
];

interface Committee {
  id: string;
  slug: string;
}

/** Devuelve solo los comités vivos: nadie se siembra en uno desactivado. */
async function seedCommittees(): Promise<Committee[]> {
  const rows: Committee[] = [];
  for (const item of [...COMMITTEES].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const values = {
      slug: item.slug,
      name: item.slug.toUpperCase(),
      logoKey: item.slug,
      status: item.deactivatedOn ? ("INACTIVE" as const) : ("ACTIVE" as const),
      publicationStatus: "PUBLISHED" as const,
      deactivatedOn: item.deactivatedOn ?? null,
    };
    const [row] = await db
      .insert(committee)
      .values(values)
      .onConflictDoUpdate({
        target: committee.slug,
        set: {
          logoKey: values.logoKey,
          status: values.status,
          deactivatedOn: values.deactivatedOn,
        },
      })
      .returning({ id: committee.id, slug: committee.slug });
    if (row && !item.deactivatedOn) {
      rows.push(row);
    }
  }
  return rows;
}

type Status = "ACTIVE" | "ON_LEAVE" | "HONORARY" | "INACTIVE";

function statusFor(index: number): Status {
  if (index % 13 === 0) return "HONORARY";
  if (index % 7 === 0) return "ON_LEAVE";
  if (index % 11 === 0) return "INACTIVE";
  return "ACTIVE";
}

async function seedPeople(
  previousTermId: string,
  currentTermId: string,
  committees: Committee[],
): Promise<void> {
  const generalsAssigned = new Set<string>();

  for (let index = 1; index <= 40; index += 1) {
    const firstName = FIRST_NAMES[index % FIRST_NAMES.length] ?? "Persona";
    const lastName = LAST_NAMES[(index * 7) % LAST_NAMES.length] ?? "Sintética";
    const status = statusFor(index);
    const isNew = index % 4 === 0;
    const [who] = await db
      .insert(person)
      .values({
        email: demoEmail(index),
        firstName,
        lastName,
        stage: status === "INACTIVE" ? "ALUMNI" : "MEMBER",
        program: PROGRAMS[index % PROGRAMS.length] ?? null,
        phone: `30012345${String(index).padStart(2, "0")}`,
        source: "SEED",
      })
      .onConflictDoUpdate({ target: person.email, set: { firstName, lastName } })
      .returning({ id: person.id });
    if (!who) continue;
    await db
      .insert(membership)
      .values({
        personId: who.id,
        status,
        firstTermId: isNew ? currentTermId : previousTermId,
        ...(status === "INACTIVE"
          ? {
              endedAt: new Date(`${2023 + (index % 4)}-06-10T05:00:00Z`),
              endReason: "RESIGNATION" as const,
              lastTermId: previousTermId,
            }
          : {}),
      })
      .onConflictDoUpdate({ target: membership.personId, set: { status } });

    // Entre 1 y 3 comités en el término actual; un General por comité.
    const howMany = 1 + (index % 3);
    for (let n = 0; n < howMany; n += 1) {
      const target = committees[(index * 5 + n * 9) % committees.length];
      if (!target) continue;
      const roleCode =
        !generalsAssigned.has(target.id) && status === "ACTIVE" ? "GENERAL" : "MIEMBRO";
      if (roleCode === "GENERAL") generalsAssigned.add(target.id);
      await seedCommitteeMembership({
        personId: who.id,
        committeeId: target.id,
        termId: currentTermId,
        roleCode,
        joinedAt: new Date("2026-07-13T05:00:00Z"),
        leftAt: null,
      });
    }
  }
}

/** La pertenencia y, si trae cargo, su asignación (ADR-058): ambas filas, como hace el dominio. */
async function seedCommitteeMembership(values: {
  personId: string;
  committeeId: string;
  termId: string;
  roleCode: "GENERAL" | "MIEMBRO";
  joinedAt: Date;
  leftAt: Date | null;
}): Promise<void> {
  const [row] = await db
    .insert(committeeMembership)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: committeeMembership.id });
  if (!row || values.roleCode === "MIEMBRO") return;
  const { personId, committeeId, termId, roleCode, leftAt } = values;
  await db
    .insert(committeeRoleAssignment)
    .values({ membershipId: row.id, personId, committeeId, termId, roleCode, endedAt: leftAt })
    .onConflictDoNothing();
}

// Egresados sintéticos de varios años, con comités en el término anterior, para la galería (ADR-030).
async function seedAlumni(previousTermId: string, committees: Committee[]): Promise<void> {
  for (let index = 41; index <= 48; index += 1) {
    const firstName = FIRST_NAMES[(index * 3) % FIRST_NAMES.length] ?? "Persona";
    const lastName = LAST_NAMES[(index * 5) % LAST_NAMES.length] ?? "Sintética";
    const [who] = await db
      .insert(person)
      .values({
        email: demoEmail(index),
        firstName,
        lastName,
        stage: "ALUMNI",
        program: PROGRAMS[index % PROGRAMS.length] ?? null,
        source: "SEED",
      })
      .onConflictDoUpdate({ target: person.email, set: { stage: "ALUMNI" } })
      .returning({ id: person.id });
    if (!who) continue;
    await db
      .insert(membership)
      .values({
        personId: who.id,
        status: "INACTIVE",
        firstTermId: previousTermId,
        lastTermId: previousTermId,
        endedAt: new Date(`${2022 + (index % 4)}-06-15T05:00:00Z`),
        endReason: index % 2 === 0 ? "GRADUATION" : "RESIGNATION",
      })
      .onConflictDoNothing();
    for (let n = 0; n < 1 + (index % 2); n += 1) {
      const target = committees[(index * 7 + n * 11) % committees.length];
      if (!target) continue;
      const roleCode = n === 0 && index % 4 === 0 ? "GENERAL" : "MIEMBRO";
      await seedCommitteeMembership({
        personId: who.id,
        committeeId: target.id,
        termId: previousTermId,
        roleCode,
        joinedAt: new Date("2026-01-19T05:00:00Z"),
        leftAt: new Date("2026-06-06T05:00:00Z"),
      });
    }
  }
}

// Consentimientos sintéticos: membresía para todos (como haría el roster), foto y galería para algunos.
async function seedConsents(): Promise<void> {
  const people = await db
    .select({ id: person.id, email: person.email, stage: person.stage })
    .from(person)
    .where(eq(person.source, "SEED"));
  for (const who of people) {
    const index = Number.parseInt(who.email.replace(/\D/g, ""), 10) || 0;
    const purposes: Array<Pick<typeof consent.$inferInsert, "purpose" | "source">> = [
      { purpose: "MEMBERSHIP", source: "IMPORT" },
    ];
    if (index % 2 === 0) purposes.push({ purpose: "DIRECTORY_PHOTO", source: "SELF" });
    if (index % 3 === 0) purposes.push({ purpose: "COMMUNICATIONS", source: "SELF" });
    if (who.stage === "ALUMNI" && index % 2 === 0) {
      purposes.push({ purpose: "MEMORIAL", source: "ADMIN" });
    }
    for (const item of purposes) {
      await db
        .insert(consent)
        .values({ personId: who.id, ...item, policyVersion: POLICY_VERSION })
        .onConflictDoNothing();
    }
  }
}

// Cargos de junta y de GH sintéticos en el término actual (ADR-034). Las vicepresidencias lideran los
// comités de trabajo (ADR-036); el CCM, la de Comunicaciones y Mercadeo (ADR-194, Est. art. 27.8).
const GH_HEAD = 3;
const GH_DIRECTOR = 5;
const APPOINTMENTS = [
  [1, "PRESIDENT"],
  [2, "VP_GH"],
  [GH_HEAD, "GH_HEAD"],
  [GH_DIRECTOR, "GH_DIRECTOR"],
  [6, "VP_PUBLIC_RELATIONS"],
  [10, "VP_ADMIN"],
  [9, "VP_FINANCE"],
  [19, "VP_COMMUNICATIONS"],
] as const;

type AppointmentKind = (typeof APPOINTMENTS)[number][1];

async function seedAppointments(currentTermId: string): Promise<void> {
  for (const [n, kind] of APPOINTMENTS) {
    const who = await personByEmail(db, demoEmail(n));
    if (!who) continue;
    const [existing] = await db
      .select({ id: appointment.id })
      .from(appointment)
      .where(
        and(
          eq(appointment.personId, who.id),
          eq(appointment.kind, kind),
          eq(appointment.termId, currentTermId),
        ),
      )
      .limit(1);
    if (!existing)
      await db.insert(appointment).values({ personId: who.id, kind, termId: currentTermId });
  }
}

async function seedAdmin(previousTermId: string, committees: Committee[]): Promise<void> {
  const [admin] = await db
    .insert(person)
    .values({
      email: ADMIN_EMAIL,
      firstName: "Admin",
      lastName: "Demo",
      stage: "MEMBER",
      source: "SEED",
    })
    .onConflictDoUpdate({ target: person.email, set: { firstName: "Admin" } })
    .returning({ id: person.id });
  if (!admin) return;
  await db
    .insert(membership)
    .values({ personId: admin.id, status: "ACTIVE", firstTermId: previousTermId })
    .onConflictDoNothing();
  await db.insert(permission).values({ personId: admin.id, code: "ADMIN" }).onConflictDoNothing();
  // Dos líderes: los Generales de los dos primeros comités.
  for (const target of committees.slice(0, 2)) {
    const [general] = await db
      .select({ personId: committeeMembership.personId })
      .from(committeeMembership)
      .where(
        sql`${committeeMembership.committeeId} = ${target.id} and ${committeeMembership.roleCode} = 'GENERAL' and ${committeeMembership.leftAt} is null`,
      )
      .limit(1);
    if (general) {
      await db
        .insert(permission)
        .values({
          personId: general.personId,
          code: "COMMITTEE_LEADER",
          committeeId: target.id,
          grantedById: admin.id,
        })
        .onConflictDoNothing();
    }
  }
}

// Tablas de permanencia de referencia: la general de 2026-2 y la de A3, idempotentes por clave; GH
// las ajusta desde /admin/permanencia/reglas.
async function seedPermanenceRules(currentTermId: string, committees: Committee[]): Promise<void> {
  const a3 = committees.find((item) => item.slug === "a3");
  const rows = [
    ...referenceGeneralRules(3).map((rule) => ({ committeeId: null, rule })),
    ...(a3 ? referenceCommitteeRules().map((rule) => ({ committeeId: a3.id, rule })) : []),
  ];
  for (const { committeeId, rule } of rows) {
    await db
      .insert(permanenceRule)
      .values({
        termId: currentTermId,
        scope: committeeId ? "COMMITTEE" : "GENERAL",
        committeeId,
        ...ruleInputSchema.parse(rule),
      })
      .onConflictDoNothing();
  }
}

// Condiciones de permanencia sintéticas (ADR-027): una persona en periodo de prueba y una transferencia
// interna, para ver los umbrales 80 y 70 en Mi OE y en cumplimiento; y el recompute del término.
async function seedPermanenceConditions(currentTermId: string): Promise<void> {
  const probation = await personByEmail(db, demoEmail(17));
  if (probation) {
    await db
      .insert(membershipTerm)
      .values({ personId: probation.id, termId: currentTermId, probation: true, reason: "Semilla" })
      .onConflictDoNothing();
  }
  const transferred = await personByEmail(db, demoEmail(18));
  if (transferred) {
    const [row] = await db
      .select({ id: committeeMembership.id })
      .from(committeeMembership)
      .where(
        and(
          eq(committeeMembership.personId, transferred.id),
          eq(committeeMembership.termId, currentTermId),
        ),
      )
      .limit(1);
    if (row) {
      await db
        .update(committeeMembership)
        .set({ transferredIn: true })
        .where(eq(committeeMembership.id, row.id));
    }
  }
  await enqueueEvent(
    db,
    eventOf(
      permanenceRecompute,
      { termId: currentTermId },
      { dedupeKey: `permanence:${currentTermId}:*` },
    ),
  );
}

// Grupos de trabajo sintéticos: los siete comités de trabajo con el líder de su cargo, un GT, un
// GAP, un GAP OE, la barra brava y la tarea de nuevos, con miembros y evaluaciones.
const WORK_GROUPS: Array<{
  code: string | null;
  name: string;
  kind: (typeof workGroup.$inferInsert)["kind"];
  leader: AppointmentKind | null;
  evaluator: number | null;
  members: Array<[number, "PENDING" | "GOOD" | "INSUFFICIENT"]>;
}> = [
  {
    code: "CAP",
    name: "Comité de Acompañamiento Presidencial",
    kind: "WORK_COMMITTEE",
    leader: "PRESIDENT",
    evaluator: GH_DIRECTOR,
    members: [[13, "PENDING"]],
  },
  {
    code: "CGH",
    name: "Comité de Gestión Humana",
    kind: "WORK_COMMITTEE",
    leader: "VP_GH",
    evaluator: GH_DIRECTOR,
    members: [
      [2, "GOOD"],
      [15, "PENDING"],
    ],
  },
  {
    code: "CCM",
    name: "Comité de Creatividad y Mercadeo",
    kind: "WORK_COMMITTEE",
    leader: "VP_COMMUNICATIONS",
    evaluator: GH_DIRECTOR,
    members: [],
  },
  {
    code: "CAE",
    name: "Comité de Alianzas Estratégicas",
    kind: "WORK_COMMITTEE",
    leader: "VP_PUBLIC_RELATIONS",
    evaluator: GH_DIRECTOR,
    members: [],
  },
  {
    code: "CML",
    name: "Comité de Mejoramiento Logístico",
    kind: "WORK_COMMITTEE",
    leader: "VP_ADMIN",
    evaluator: GH_DIRECTOR,
    members: [[18, "GOOD"]],
  },
  {
    code: "CAF",
    name: "Comité de Acompañamiento Financiero",
    kind: "WORK_COMMITTEE",
    leader: "VP_FINANCE",
    evaluator: GH_DIRECTOR,
    members: [],
  },
  {
    code: "ATHLETIC",
    name: "Equipo deportivo Athletic OE",
    kind: "WORK_COMMITTEE",
    leader: null,
    evaluator: null,
    members: [[10, "PENDING"]],
  },
  {
    code: null,
    name: "GT Inventiva 2026-2",
    kind: "GT_MACROEVENT",
    leader: "VP_PUBLIC_RELATIONS",
    evaluator: GH_DIRECTOR,
    members: [
      [1, "GOOD"],
      [2, "GOOD"],
      [17, "PENDING"],
    ],
  },
  {
    code: null,
    name: "GAP Días EAFIT",
    kind: "GAP",
    leader: "VP_ADMIN",
    evaluator: GH_DIRECTOR,
    members: [
      [4, "PENDING"],
      [6, "GOOD"],
      [17, "GOOD"],
    ],
  },
  {
    code: null,
    name: "GAP OE VTG",
    kind: "GAP_OE",
    leader: "PRESIDENT",
    evaluator: GH_DIRECTOR,
    members: [[9, "GOOD"]],
  },
  {
    code: null,
    name: "Barra brava 2026-2",
    kind: "BARRA_BRAVA",
    leader: null,
    evaluator: GH_DIRECTOR,
    members: [
      [10, "GOOD"],
      [12, "INSUFFICIENT"],
    ],
  },
  {
    code: null,
    name: "Decoración de oficina 2026-2",
    kind: "NEW_MEMBER_TASK",
    leader: "GH_HEAD",
    evaluator: GH_HEAD,
    members: [
      [4, "GOOD"],
      [8, "PENDING"],
    ],
  },
];

async function seedWorkGroups(currentTermId: string): Promise<void> {
  const appointed = await db
    .select({ kind: appointment.kind, personId: appointment.personId })
    .from(appointment)
    .where(eq(appointment.termId, currentTermId));
  const holderOf = (kind: AppointmentKind | null) =>
    appointed.find((row) => row.kind === kind)?.personId ?? null;
  for (const { code, name, kind, leader, evaluator, members } of WORK_GROUPS) {
    const [existing] = await db
      .select({ id: workGroup.id })
      .from(workGroup)
      .where(and(eq(workGroup.termId, currentTermId), eq(workGroup.name, name)))
      .limit(1);
    const [group] = existing
      ? [existing]
      : await db
          .insert(workGroup)
          .values({ termId: currentTermId, kind, name, code, leaderPersonId: holderOf(leader) })
          .returning({ id: workGroup.id });
    if (!group) continue;
    const evaluatorId = evaluator ? (await personByEmail(db, demoEmail(evaluator)))?.id : null;
    if (evaluatorId) {
      await db
        .insert(workGroupEvaluator)
        .values({ groupId: group.id, personId: evaluatorId })
        .onConflictDoNothing();
    }
    for (const [n, evaluation] of members) {
      const who = await personByEmail(db, demoEmail(n));
      if (!who) continue;
      const pending = evaluation === "PENDING";
      await db
        .insert(workGroupMembership)
        .values({
          groupId: group.id,
          personId: who.id,
          evaluation,
          evaluatedById: pending ? null : (evaluatorId ?? null),
          evaluatedAt: pending ? null : new Date(),
          note: evaluation === "INSUFFICIENT" ? "No fue a los partidos" : null,
        })
        .onConflictDoNothing();
    }
  }
}

// Un destacado del mes sintético en A3 con su anuncio en la cartelera del comité.
async function seedRecognition(currentTermId: string, committees: Committee[]): Promise<void> {
  const a3 = committees.find((item) => item.slug === "a3");
  if (!a3) return;
  const [existing] = await db
    .select({ id: recognition.id })
    .from(recognition)
    .where(and(eq(recognition.termId, currentTermId), eq(recognition.committeeId, a3.id)))
    .limit(1);
  if (existing) return;
  // Cualquier miembro sintético de A3 este semestre (el seed reparte los comités por índice).
  const [who] = await db
    .select({ id: person.id, firstName: person.firstName, lastName: person.lastName })
    .from(person)
    .innerJoin(committeeMembership, eq(committeeMembership.personId, person.id))
    .where(
      and(
        eq(committeeMembership.committeeId, a3.id),
        eq(committeeMembership.termId, currentTermId),
        eq(person.source, "SEED"),
      ),
    )
    .orderBy(person.email)
    .limit(1);
  if (!who) return;
  const name = `${who.firstName} ${who.lastName}`;
  const title = `Destacado de agosto: ${name}`;
  const [createdAnnouncement] = await db
    .insert(announcement)
    .values({
      title,
      body: `A3 reconoce a ${name} como destacado del mes de agosto. ¡OE OE OE!`,
      audience: "MEMBERS",
      committeeId: a3.id,
      publishedAt: new Date(),
    })
    .returning({ id: announcement.id });
  await db.insert(recognition).values({
    personId: who.id,
    kind: "MEMBER_OF_MONTH",
    committeeId: a3.id,
    termId: currentTermId,
    month: 8,
    title,
    announcementId: createdAnnouncement?.id ?? null,
  });
}

// Contenido sintético para ver el portal en local y staging: anuncios "de prueba" y una edición "de
// prueba" por macroevento con fechas relativas a hoy. No son fechas ni textos de la OE
// (11-contenido-pendiente.md).
const ANNOUNCEMENTS = [
  {
    title: "Anuncio de prueba: así se ve la cartelera",
    body: "Este anuncio es **sintético**: existe para revisar la cartelera en local. Los anuncios reales los publica comunicaciones desde el admin.\n\n- Se puede fijar arriba\n- Se puede despublicar",
    pinned: true,
    daysAgo: 1,
  },
  {
    title: "Anuncio de prueba: segundo anuncio",
    body: "Otro anuncio sintético, sin fijar, para ver la rotación de colores del feed.",
    pinned: false,
    daysAgo: 3,
  },
];

async function seedAnnouncements(): Promise<void> {
  for (const { daysAgo, ...values } of ANNOUNCEMENTS) {
    const [existing] = await db
      .select({ id: announcement.id })
      .from(announcement)
      .where(eq(announcement.title, values.title))
      .limit(1);
    if (existing) continue;
    await db.insert(announcement).values({
      ...values,
      audience: "PUBLIC",
      publishedAt: new Date(Date.now() - daysAgo * DAY),
    });
  }
}

/** Días desde hoy hasta la edición de prueba de cada macroevento. */
const EDITION_OFFSETS: Record<string, number> = {
  "dias-eafit": 10,
  inventiva: 24,
  enfemenino: 40,
  "subsidios-oe": -20,
};

async function seedEditions(organizers: Committee[]): Promise<void> {
  const events = await db.select({ id: event.id, slug: event.slug }).from(event);
  for (const item of events) {
    const offset = EDITION_OFFSETS[item.slug];
    if (offset === undefined) continue;
    const startsAt = new Date(Date.now() + offset * DAY);
    startsAt.setUTCHours(23, 0, 0, 0); // 18:00 en Bogotá
    const [edition] = await db
      .insert(eventEdition)
      .values({
        eventId: item.id,
        slug: "prueba",
        name: "Edición de prueba",
        description:
          "Edición **sintética** para revisar el portal en local: la fecha, el lugar y los organizadores no son datos reales de la OE.",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 3 * HOUR),
        location: "Lugar de prueba (dato sintético)",
        publicationStatus: "PUBLISHED",
      })
      .onConflictDoNothing()
      .returning({ id: eventEdition.id });
    if (!edition) continue;
    await db
      .insert(editionCommittee)
      .values(organizers.map((target) => ({ editionId: edition.id, committeeId: target.id })))
      .onConflictDoNothing();
  }
}

const SEEDED_AT = Date.now();
const hoursFromNow = (n: number) => new Date(SEEDED_AT + n * HOUR);
const LAST_WEEK = -24 * 7;

// Ocasiones "de prueba" del término actual en los cuatro estados (ADR-035): con publicId fijo para
// que db:reset las deje siempre igual. Las fechas van relativas a hoy para que una quede abierta.
function demoOccasions(
  committeeId: string | null,
): Array<Omit<typeof occasion.$inferInsert, "termId">> {
  return [
    {
      publicId: "demo000001",
      title: "Integración de prueba",
      category: "INTEGRATION",
      points: 20,
      status: "OPEN",
      startsAt: hoursFromNow(1),
      checkInOpensAt: hoursFromNow(-1),
      checkInClosesAt: hoursFromNow(4),
      location: "Bloque 38",
    },
    {
      publicId: "demo000002",
      title: "Asamblea ordinaria de prueba",
      kind: "ASSEMBLY",
      assemblyKind: "ORDINARY",
      points: 0,
      status: "OPEN",
      startsAt: hoursFromNow(2),
      checkInOpensAt: hoursFromNow(-1),
      checkInClosesAt: hoursFromNow(5),
      location: "Auditorio",
    },
    {
      publicId: "demo000003",
      title: "Charla de prueba (cerrada)",
      category: "TALK",
      points: 10,
      status: "CLOSED",
      startsAt: hoursFromNow(LAST_WEEK),
      checkInOpensAt: hoursFromNow(LAST_WEEK - 1),
      checkInClosesAt: hoursFromNow(LAST_WEEK + 3),
      closedAt: hoursFromNow(-24 * 6),
      location: "Bloque 29",
    },
    {
      publicId: "demo000004",
      title: "Reunión de prueba con código",
      category: "COMMITTEE_MEETING",
      points: 0,
      status: "OPEN",
      requireRotatingCode: true,
      rotatingSecret: "secreto-de-prueba-solo-para-desarrollo",
      committeeId,
      startsAt: hoursFromNow(0),
      checkInOpensAt: hoursFromNow(-1),
      checkInClosesAt: hoursFromNow(2),
      location: "Oficina de la OE",
    },
    {
      publicId: "demo000005",
      title: "Taller de prueba (borrador)",
      category: "WORKSHOP",
      points: 15,
      status: "DRAFT",
      startsAt: hoursFromNow(24 * 7),
      checkInOpensAt: hoursFromNow(24 * 7 - 1),
      checkInClosesAt: hoursFromNow(24 * 7 + 3),
      location: "Por definir",
    },
  ];
}

async function seedOccasions(currentTermId: string, committees: Committee[]): Promise<void> {
  for (const row of demoOccasions(committees[0]?.id ?? null)) {
    const values = { termId: currentTermId, approval: "AUTO" as const, ...row };
    await db
      .insert(occasion)
      .values(values)
      .onConflictDoUpdate({ target: occasion.publicId, set: values });
  }

  // La cerrada tiene asistentes con crédito, para que consola, ledger y rankings muestren datos.
  const [closed] = await db
    .select({ id: occasion.id, title: occasion.title, points: occasion.points })
    .from(occasion)
    .where(eq(occasion.publicId, "demo000003"));
  if (!closed) return;
  const attendees = await activeMembers(db).limit(12);
  await seedAttendance(
    db,
    closed,
    currentTermId,
    attendees.map((who, index) => ({
      personId: who.id,
      source: index % 3 === 0 ? "HOST" : "SELF_QR",
      at: hoursFromNow(LAST_WEEK + index / 12),
    })),
  );
}

try {
  // Solo datos sintéticos: la migración de producción conserva el marcador "pendiente".
  await db
    .insert(appConfig)
    .values({ key: "privacy.policyVersion", value: POLICY_VERSION })
    .onConflictDoUpdate({
      target: appConfig.key,
      set: { value: POLICY_VERSION, updatedAt: new Date() },
    });
  const [policy] = await db.select().from(pointSeparationPolicy);
  if (!policy) throw new Error("Falta la frontera de GH Points y Juegos");
  const previousTermId = await seedTerm(PREVIOUS_TERM, policy.firstTermCode);
  const currentTermId = await seedTerm(CURRENT_TERM, policy.firstTermCode);
  const committees = await seedCommittees();
  await seedPeople(previousTermId, currentTermId, committees);
  await seedAlumni(previousTermId, committees);
  await seedAdmin(previousTermId, committees);
  await seedConsents();
  await seedAppointments(currentTermId);
  await seedPermanenceRules(currentTermId, committees);
  await seedWorkGroups(currentTermId);
  await seedRecognition(currentTermId, committees);
  await seedPermanenceConditions(currentTermId);
  await seedAnnouncements();
  await seedEditions(committees.slice(0, 2));
  await seedOccasions(currentTermId, committees);
  await seedPhase5(db, currentTermId);
  await seedPhase6(db, currentTermId);
  await seedGamification(db, currentTermId);
  await seedTheGames(db);
  const [people] = await db.select({ n: count() }).from(person).where(eq(person.source, "SEED"));
  const [admins] = await db
    .select({ n: count() })
    .from(permission)
    .where(eq(permission.code, "ADMIN"));
  logger.info(
    { committees: committees.length, people: people?.n, admins: admins?.n },
    "seed sintético aplicado",
  );
} finally {
  await closeDb();
}
