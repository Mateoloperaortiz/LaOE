import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, id, timestampTz, updatedAt } from "@/db/columns";
import { boardApprovalStatus, publicationStatus } from "@/db/enums";
import { event, eventEdition } from "@/modules/events/schema";
import { term } from "@/modules/terms/schema";

// La persona es el eje del CRM (ADR-002); la membresía es su ciclo de vida (ADR-003).

export const personKind = pgEnum("person_kind", ["STUDENT", "EXTERNAL"]);
export const personStage = pgEnum("person_stage", ["PROSPECT", "APPLICANT", "MEMBER", "ALUMNI"]);
export const membershipStatus = pgEnum("membership_status", [
  "ACTIVE",
  "ON_LEAVE",
  "HONORARY",
  "INACTIVE",
]);
// La expulsión y la pérdida de la calidad de estudiante son causales propias (ADR-060 regla 3).
export const membershipEndReason = pgEnum("membership_end_reason", [
  "GRADUATION",
  "RESIGNATION",
  "PERMANENCE",
  "EXPULSION",
  "STUDENT_STATUS_LOST",
  "OTHER",
]);
// ON_TRIAL: comité creado o reactivado en su periodo de prueba (Regl. art. 25; ADR-060 regla 8).
export const committeeStatus = pgEnum("committee_status", ["ACTIVE", "INACTIVE", "ON_TRIAL"]);
export const consentPurpose = pgEnum("consent_purpose", [
  "MEMBERSHIP",
  "COMMUNICATIONS",
  "DIRECTORY_PHOTO",
  "MEMORIAL",
  "DATA_PROCESSING",
]);
export const consentSource = pgEnum("consent_source", ["FORM", "IMPORT", "ADMIN", "SELF"]);
export const appointmentKind = pgEnum("appointment_kind", [
  "PRESIDENT",
  "VP_GH",
  "VP_PUBLIC_RELATIONS",
  "VP_ADMIN",
  "VP_FINANCE",
  "VP_COMMUNICATIONS",
  "GH_HEAD",
  "GH_DIRECTOR",
  "MACROEVENT_DIRECTOR",
  "OTHER",
]);

export const person = pgTable(
  "person",
  {
    id: id(),
    email: text().notNull(), // identidad de acceso, siempre en minúsculas
    kind: personKind().notNull().default("STUDENT"),
    stage: personStage().notNull().default("PROSPECT"),
    firstName: text().notNull(),
    lastName: text().notNull(),
    fullName: text().generatedAlwaysAs(sql`first_name || ' ' || last_name`),
    preferredName: text(),
    phone: text(),
    personalEmail: text(), // contacto, nunca identidad
    program: text(),
    documentType: text(),
    documentNumber: text(),
    epikId: text(),
    cardUid: text(),
    birthDate: date({ mode: "string" }),
    // Referencia a media_asset validada en el dominio: una clave foránea aquí haría un ciclo content ↔ people.
    photoAssetId: text(),
    source: text().notNull().default("ADMIN"),
    // Las sesiones creadas antes de esta marca no valen: cambiar estado o correo la estampa (ADR-034).
    sessionsRevokedAt: timestampTz(),
    deletionRequestedAt: timestampTz(),
    anonymizedAt: timestampTz(),
    // La actividad en la capa social se ve solo si la persona la prende (ADR-175 regla 1).
    socialVisible: boolean().notNull().default(false),
    legacyId: text(), // id de Member en GHPOINTS
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("person_email_unique").on(t.email),
    uniqueIndex("person_card_uid_unique").on(t.cardUid).where(sql`${t.cardUid} is not null`),
    check(
      "person_card_uid_format",
      sql`${t.cardUid} is null or ${t.cardUid} ~ '^[0-9A-F]{2}( [0-9A-F]{2}){3}$'`,
    ),
    uniqueIndex("person_legacy_id_unique").on(t.legacyId).where(sql`${t.legacyId} is not null`),
    check("person_email_lowercase", sql`${t.email} = lower(${t.email})`),
    check("person_document_type_known", sql`${t.documentType} in ('CC', 'TI', 'CE', 'PPT')`),
    index("person_stage_idx").on(t.stage),
  ],
);

// Consentimiento versionado por propósito (ADR-014): una fila por aceptación; revocar estampa revokedAt.
export const consent = pgTable(
  "consent",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    purpose: consentPurpose().notNull(),
    source: consentSource().notNull(),
    policyVersion: text().notNull(),
    acceptedAt: createdAt(),
    ip: text(),
    revokedAt: timestampTz(),
  },
  (t) => [
    uniqueIndex("consent_live_unique").on(t.personId, t.purpose).where(sql`${t.revokedAt} is null`),
    index("consent_person_idx").on(t.personId, t.purpose),
  ],
);

// Catálogo de cargos de la mesa directiva de un macroevento (Regl. art. 42 a 44; Est. art. 52 a 56;
// ADR-060 regla 9), sembrado por la migración 0022.
export const macroeventRole = pgTable("macroevent_role", {
  code: text().primaryKey(),
  label: text().notNull(),
  sortOrder: integer().notNull().default(0),
});

// Cargo de junta o de GH, visible y con historia; el líder de comité es roleCode = GENERAL (ADR-034).
// Un MACROEVENT_DIRECTOR lleva la edición y el cargo del catálogo, con titular y codirección
// (ADR-060 regla 9); los índices no nombran el valor nuevo del enum: la edición ya lo implica.
export const appointment = pgTable(
  "appointment",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    kind: appointmentKind().notNull(),
    committeeId: text().references(() => committee.id),
    termId: text()
      .notNull()
      .references(() => term.id),
    editionId: text().references(() => eventEdition.id, { onDelete: "cascade" }),
    roleCode: text().references(() => macroeventRole.code),
    coDirector: boolean().notNull().default(false),
    title: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("appointment_person_idx").on(t.personId, t.termId),
    index("appointment_edition_idx").on(t.editionId),
    uniqueIndex("appointment_edition_titular_unique")
      .on(t.editionId, t.roleCode)
      .where(sql`${t.editionId} is not null and ${t.coDirector} = false`),
    uniqueIndex("appointment_edition_codireccion_unique")
      .on(t.editionId, t.roleCode)
      .where(sql`${t.editionId} is not null and ${t.coDirector} = true`),
    uniqueIndex("appointment_edition_person_unique")
      .on(t.editionId, t.personId)
      .where(sql`${t.editionId} is not null`),
    check(
      "appointment_macroevent_consistent",
      sql`(${t.kind}::text = 'MACROEVENT_DIRECTOR') = (${t.editionId} is not null and ${t.roleCode} is not null)`,
    ),
  ],
);

// Condición de la persona en un término: periodo de prueba (umbral 80 %). Sin comité aplica a todos
// sus comités (la carga el roster o ADMIN); con comité, solo a ese (la escribe el cierre para el
// comité donde quedó en la banda, o ADMIN eligiéndolo): la categoría es por comité (ADR-060 regla 2).
export const membershipTerm = pgTable(
  "membership_term",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    termId: text()
      .notNull()
      .references(() => term.id),
    committeeId: text().references(() => committee.id),
    probation: boolean().notNull().default(false),
    /** La mesa de un comité nuevo o reactivado se reporta como activa aunque sea nueva (Est. art. 5 par. 1). */
    reportAsVeteran: boolean().notNull().default(false),
    /** Condición de nuevo retomada al volver de una licencia; no cambia el ingreso histórico. */
    resumedNew: boolean().notNull().default(false),
    resumedTransfer: boolean().notNull().default(false),
    reason: text(),
    decidedById: text().references(() => person.id, { onDelete: "set null" }),
    /** Constancia de que se verificaron los requisitos académicos del término, sin promedio ni materias (ADR-060 regla 13). */
    academicVerifiedOn: date({ mode: "string" }),
    academicVerifiedById: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("membership_term_person_term_unique")
      .on(t.personId, t.termId)
      .where(sql`${t.committeeId} is null`),
    uniqueIndex("membership_term_committee_unique")
      .on(t.personId, t.termId, t.committeeId)
      .where(sql`${t.committeeId} is not null`),
  ],
);

export interface LeaveCondition {
  committeeId: string | null;
  probation: boolean;
  reportAsVeteran: boolean;
  resumedNew: boolean;
  resumedTransfer?: boolean;
}

export const membership = pgTable(
  "membership",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    status: membershipStatus().notNull().default("ACTIVE"),
    // Una baja o anonimización invalida las credenciales anteriores aun antes de drenar el outbox.
    walletEpoch: integer().notNull().default(0),
    firstTermId: text()
      .notNull()
      .references(() => term.id),
    lastTermId: text().references(() => term.id),
    // Regreso previsto de una licencia (Est. art. 5.4: máximo un año; ADR-060 regla 10); null fuera de ella.
    leaveUntil: date({ mode: "string" }),
    leaveCondition: jsonb().$type<LeaveCondition[]>(),
    endedAt: timestampTz(),
    endReason: membershipEndReason(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("membership_person_unique").on(t.personId),
    index("membership_status_idx").on(t.status),
    check("membership_end_consistent", sql`(${t.endedAt} is null) = (${t.endReason} is null)`),
  ],
);

export const membershipEvent = pgTable(
  "membership_event",
  {
    id: id(),
    membershipId: text()
      .notNull()
      .references(() => membership.id, { onDelete: "cascade" }),
    fromStatus: membershipStatus(),
    toStatus: membershipStatus().notNull(),
    reason: text(),
    actorId: text().references(() => person.id, { onDelete: "set null" }),
    at: createdAt(),
  },
  (t) => [index("membership_event_membership_idx").on(t.membershipId, t.at)],
);

export const committee = pgTable(
  "committee",
  {
    id: id(),
    slug: text().notNull(),
    name: text().notNull(),
    status: committeeStatus().notNull().default("ACTIVE"),
    color: text(),
    logoKey: text(), // archivo en public/logos/committees
    presentation: text(),
    contactUrl: text(),
    publicationStatus: publicationStatus().notNull().default("DRAFT"),
    /** Periodo de prueba de un comité creado o reactivado: seis meses, ampliables a un año (Regl. art. 25). */
    trialStartsOn: date({ mode: "string" }),
    trialEndsOn: date({ mode: "string" }),
    /** Cuándo la junta lo desactivó (Regl. art. 26); reactivar solo tras dos meses (art. 64). */
    deactivatedOn: date({ mode: "string" }),
    legacyId: text(), // id de Committee en GHPOINTS
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("committee_slug_unique").on(t.slug),
    uniqueIndex("committee_legacy_id_unique").on(t.legacyId).where(sql`${t.legacyId} is not null`),
    check("committee_slug_format", sql`${t.slug} ~ '^[a-z0-9-]+$'`),
    check(
      "committee_trial_consistent",
      sql`(${t.trialStartsOn} is null) = (${t.trialEndsOn} is null)`,
    ),
    check(
      "committee_trial_ordered",
      sql`${t.trialEndsOn} is null or ${t.trialEndsOn} >= ${t.trialStartsOn}`,
    ),
  ],
);

// Catálogo de cargos dentro del comité (ADR-029, ADR-058): cuáles son dirección, cuáles no pueden
// faltar en un comité y qué capacidades habilita cada uno (vocabulario cerrado en domain/capabilities.ts).
// Un cargo retirado (ADR-060 regla 4) no se ofrece al nombrar; los vivos que lo tengan siguen hasta
// cerrarse y el roster lo traduce al que lo reemplaza (Publicidad → Mercadeo desde los Estatutos 2026).
export const committeeRole = pgTable("committee_role", {
  code: text().primaryKey(),
  label: text().notNull(),
  isLeadership: boolean().notNull().default(false),
  required: boolean().notNull().default(false),
  capabilities: text().array().notNull().default(sql`'{}'::text[]`),
  sortOrder: integer().notNull().default(0),
  retired: boolean().notNull().default(false),
  replacedByCode: text().references((): AnyPgColumn => committeeRole.code),
});

export const committeeMembership = pgTable(
  "committee_membership",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    termId: text()
      .notNull()
      .references(() => term.id),
    // Cargo principal derivado de `committee_role_assignment` (ADR-058): el vivo de menor orden, o
    // MIEMBRO si no hay ninguno. Lo recalcula cada escritura; los cargos completos viven abajo.
    roleCode: text()
      .notNull()
      .default("MIEMBRO")
      .references(() => committeeRole.code),
    transferredIn: boolean().notNull().default(false),
    joinedAt: timestampTz(),
    leftAt: timestampTz(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("committee_membership_person_committee_term_unique").on(
      t.personId,
      t.committeeId,
      t.termId,
    ),
    index("committee_membership_term_idx").on(t.termId, t.committeeId),
  ],
);

// Cargos asignados a una pertenencia (ADR-058): titular o codirección por cargo, con inicio y fin.
// `personId`, `committeeId` y `termId` se copian de la pertenencia para que los índices únicos vivan
// en la base: un titular y una codirección por cargo, comité y término, y sin cargo repetido en la
// misma pertenencia.
export const committeeRoleAssignment = pgTable(
  "committee_role_assignment",
  {
    id: id(),
    membershipId: text()
      .notNull()
      .references(() => committeeMembership.id, { onDelete: "cascade" }),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    termId: text()
      .notNull()
      .references(() => term.id),
    roleCode: text()
      .notNull()
      .references(() => committeeRole.code),
    coDirector: boolean().notNull().default(false),
    startedAt: timestampTz().notNull().defaultNow(),
    endedAt: timestampTz(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("committee_role_assignment_titular_unique")
      .on(t.committeeId, t.termId, t.roleCode)
      .where(sql`${t.coDirector} = false and ${t.endedAt} is null`),
    uniqueIndex("committee_role_assignment_codireccion_unique")
      .on(t.committeeId, t.termId, t.roleCode)
      .where(sql`${t.coDirector} = true and ${t.endedAt} is null`),
    uniqueIndex("committee_role_assignment_membership_role_unique")
      .on(t.membershipId, t.roleCode)
      .where(sql`${t.endedAt} is null`),
    index("committee_role_assignment_person_term_idx").on(t.personId, t.termId),
    index("committee_role_assignment_committee_term_idx").on(t.committeeId, t.termId),
  ],
);

// Etiquetas y segmentos describen personas, no las deciden (02-crm.md). Viven aquí y no en `crm`
// porque el listado y los exportes de personas los necesitan y `people` no depende de `crm` (ADR-034).
export const tag = pgTable(
  "tag",
  {
    id: id(),
    name: text().notNull(),
    color: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tag_name_unique").on(sql`lower(${t.name})`)],
);

export const personTag = pgTable(
  "person_tag",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    tagId: text()
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("person_tag_unique").on(t.personId, t.tagId)],
);

// Filtro guardado; se valida con Zod al leer (segmentFilterSchema).
export const segment = pgTable("segment", {
  id: id(),
  name: text().notNull(),
  filter: jsonb().$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdById: text().references(() => person.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// Aval personal de la VP de GH para postularse a una mesa (ADR-195, A3).
export const candidacyApproval = pgTable(
  "candidacy_approval",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    termId: text()
      .notNull()
      .references(() => term.id),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    roleCode: text()
      .notNull()
      .references(() => committeeRole.code),
    status: boardApprovalStatus().notNull().default("PENDING"),
    requestedAt: createdAt(),
    decidedAt: timestampTz(),
    decidedById: text().references(() => person.id, { onDelete: "set null" }),
    decidedAs: text(),
    decisionNote: text().notNull().default(""),
  },
  (t) => [
    uniqueIndex("candidacy_approval_live_unique")
      .on(t.personId, t.termId, t.committeeId, t.roleCode)
      .where(sql`${t.status} in ('PENDING', 'APPROVED')`),
    index("candidacy_approval_queue_idx").on(t.termId, t.status, t.requestedAt),
    check("candidacy_approval_decision", sql`(${t.status} = 'PENDING') = (${t.decidedAt} is null)`),
    check(
      "candidacy_approval_authority",
      sql`${t.decidedAs} is null or ${t.decidedAs} in ('HOLDER', 'PRESIDENCY')`,
    ),
  ],
);

// Faltas y sanciones del Reglamento (cap. 9 y Anexo 1; ADR-060 regla 6): un llamado de atención
// suspende derechos y beneficios 7 días y una falta leve 20; una suspensión explícita dura hasta un
// mes; una falta grave no suspende pero advierte de expulsión; la inhabilidad para cargos dura un año;
// toda falta vence al año. Las fechas derivadas se calculan en domain/sanction-pure.ts al registrar.
export const sanctionKind = pgEnum("sanction_kind", [
  "WARNING",
  "MINOR",
  "MAJOR",
  "SUSPENSION",
  "OFFICE_BAN",
]);

/**
 * Estado de una sanción (ADR-196): la falta que anota la dirección de un comité queda por avalar hasta
 * que la VP de Gestión Humana la avale o la rechace; lo que registra la VP queda avalado. Solo lo
 * avalado tiene efecto.
 */
export const sanctionStatus = pgEnum("sanction_status", ["PENDING", "APPROVED", "REJECTED"]);

// ADR-221. Rúbrica compartida por tipo de aval. Los datos de la revisión de cada caso son efímeros.
export const ghReviewRubric = pgTable(
  "gh_review_rubric",
  {
    kind: text().$type<"SANCTION" | "CANDIDACY">().primaryKey(),
    revision: integer().notNull(),
    criteria: jsonb().$type<string[]>().notNull(),
  },
  (t) => [
    check("gh_review_rubric_kind", sql`${t.kind} in ('SANCTION', 'CANDIDACY')`),
    check("gh_review_rubric_revision", sql`${t.revision} > 0`),
    check("gh_review_rubric_size", sql`jsonb_array_length(${t.criteria}) between 1 and 12`),
  ],
);

export const sanction = pgTable(
  "sanction",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    termId: text()
      .notNull()
      .references(() => term.id),
    /** Comité o macroevento que la impuso; nulo cuando la impone la junta. */
    committeeId: text().references(() => committee.id),
    kind: sanctionKind().notNull(),
    /** Los hechos y los descargos, en palabras de quien la registra. */
    cause: text().notNull(),
    /** Artículo o numeral del Anexo 1 que aplica, si se cita. */
    reference: text(),
    occurredOn: date({ mode: "string" }).notNull(),
    suspendedFrom: date({ mode: "string" }),
    suspendedUntil: date({ mode: "string" }),
    expiresOn: date({ mode: "string" }).notNull(),
    issuedById: text().references(() => person.id, { onDelete: "set null" }),
    revokedAt: timestampTz(),
    revokedById: text().references(() => person.id, { onDelete: "set null" }),
    revokeReason: text(),
    /** Las que ya existían quedan avaladas: nada cambia para ellas (ADR-196 regla 1). */
    status: sanctionStatus().notNull().default("APPROVED"),
    decidedAt: timestampTz(),
    decidedById: text().references(() => person.id, { onDelete: "set null" }),
    /** Si decidió la titular de la VP de GH o la Presidencia que la suple (ADR-195 regla 2). */
    decidedAs: text(),
    decisionNote: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    index("sanction_person_idx").on(t.personId, t.expiresOn),
    index("sanction_status_idx").on(t.status),
    check(
      "sanction_decided_as_known",
      sql`${t.decidedAs} is null or ${t.decidedAs} in ('HOLDER', 'PRESIDENCY')`,
    ),
    check(
      "sanction_pending_undecided",
      sql`${t.status}::text <> 'PENDING' or (${t.decidedAt} is null and ${t.decidedById} is null)`,
    ),
    index("sanction_term_idx").on(t.termId),
    check(
      "sanction_suspension_consistent",
      sql`(${t.suspendedFrom} is null) = (${t.suspendedUntil} is null)`,
    ),
    check(
      "sanction_suspension_ordered",
      sql`${t.suspendedUntil} is null or ${t.suspendedUntil} >= ${t.suspendedFrom}`,
    ),
    check("sanction_expires_after", sql`${t.expiresOn} >= ${t.occurredOn}`),
    check(
      "sanction_revoke_consistent",
      sql`(${t.revokedAt} is null) = (${t.revokeReason} is null)`,
    ),
  ],
);

// Representante y suplente de cada comité ante la Asamblea Directiva (Est. art. 16.2 y 33.3; Regl.
// art. 14; ADR-060 regla 7): miembros activos del comité en el término, uno por rol.
export const representativeRole = pgEnum("representative_role", ["TITULAR", "SUPLENTE"]);

export const committeeRepresentative = pgTable(
  "committee_representative",
  {
    id: id(),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    termId: text()
      .notNull()
      .references(() => term.id),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    role: representativeRole().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("committee_representative_role_unique").on(t.committeeId, t.termId, t.role),
    uniqueIndex("committee_representative_person_unique").on(t.committeeId, t.termId, t.personId),
  ],
);

// ADR-157: constancias humanas, corte anual y propuestas; no sustituyen la votación.
export const appointmentElectionRecord = pgTable(
  "appointment_election_record",
  {
    appointmentId: text()
      .primaryKey()
      .references(() => appointment.id, { onDelete: "cascade" }),
    origin: text({ enum: ["ELECTED", "BOARD_SUBSTITUTE"] }).notNull(),
    evidence: jsonb().notNull().$type<{
      origin: "ELECTED" | "BOARD_SUBSTITUTE";
      appointmentIds: string[];
      minutes: string;
      requirementsChecked: true;
      lateCandidacy: boolean;
      qualifiedPermission: string;
      experience: "VERIFIED" | "THIRD_ROUND" | "NOT_APPLICABLE";
      generalFacultyChecked: boolean;
      compositionChecked: boolean;
      extraordinary: boolean;
      workPlan: string;
    }>(),
    reviewedBy: text().references(() => person.id, { onDelete: "set null" }),
    reviewedAt: timestampTz().notNull().defaultNow(),
  },
  (t) => [
    check("appointment_election_origin", sql`${t.origin} in ('ELECTED', 'BOARD_SUBSTITUTE')`),
  ],
);

export const macroeventReview = pgTable(
  "macroevent_review",
  {
    id: id(),
    eventId: text()
      .notNull()
      .references(() => event.id),
    year: integer().notNull(),
    assemblyOn: date({ mode: "string" }).notNull(),
    minutes: text().notNull(),
    electedRoles: jsonb().notNull().$type<string[]>(),
    status: text({ enum: ["ENABLED", "DISABLED"] }).notNull(),
    reviewedBy: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("macroevent_review_year_unique").on(t.eventId, t.year),
    check("macroevent_review_status", sql`${t.status} in ('ENABLED', 'DISABLED')`),
    check("macroevent_review_year", sql`${t.year} between 2026 and 2100`),
  ],
);

export const macroeventReactivation = pgTable(
  "macroevent_reactivation",
  {
    id: id(),
    eventId: text()
      .notNull()
      .references(() => event.id),
    year: integer().notNull(),
    submittedOn: date({ mode: "string" }).notNull(),
    electionSession: text().notNull(),
    mission: text().notNull(),
    workPlan: text().notNull(),
    roster: jsonb().notNull().$type<Array<{ roleCode: string; personId: string }>>(),
    status: text({ enum: ["PENDING", "APPROVED", "REJECTED"] })
      .notNull()
      .default("PENDING"),
    decisionMinutes: text(),
    assemblyNotice: text(),
    decidedAt: timestampTz(),
    recordedBy: text().references(() => person.id, { onDelete: "set null" }),
    decidedBy: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("macroevent_reactivation_event_year_idx").on(t.eventId, t.year),
    check(
      "macroevent_reactivation_status",
      sql`${t.status} in ('PENDING', 'APPROVED', 'REJECTED')`,
    ),
    check("macroevent_reactivation_year", sql`${t.year} between 2026 and 2100`),
  ],
);

// Empalme entre semestres (ADR-172): un documento por comité y cargo que pasa de mano en mano. Lo edita
// quien tiene el cargo; editarlo después de verificarlo lo deja sin verificar.
export const handoverDoc = pgTable(
  "handover_doc",
  {
    id: id(),
    committeeId: text()
      .notNull()
      .references(() => committee.id, { onDelete: "cascade" }),
    roleCode: text()
      .notNull()
      .references(() => committeeRole.code),
    body: text().notNull().default(""),
    updatedById: text().references(() => person.id, { onDelete: "set null" }),
    verifiedById: text().references(() => person.id, { onDelete: "set null" }),
    verifiedAt: timestampTz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("handover_doc_committee_role_unique").on(t.committeeId, t.roleCode)],
);

// Padrinos (ADR-185): un nuevo del semestre tiene a lo sumo un padrino, que es un veterano o un
// egresado con acceso. Lo asigna la Operación; anonimizar a cualquiera de los dos borra la fila.
export const mentorship = pgTable(
  "mentorship",
  {
    id: id(),
    termId: text()
      .notNull()
      .references(() => term.id, { onDelete: "cascade" }),
    menteeId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    mentorId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    assignedById: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("mentorship_term_mentee_unique").on(t.termId, t.menteeId),
    index("mentorship_mentor_idx").on(t.mentorId, t.termId),
    check("mentorship_not_self", sql`${t.menteeId} <> ${t.mentorId}`),
  ],
);

// El calendario de la junta (ADR-197 regla 6): las reuniones de la junta y las fechas clave de cada
// cargo, sincronizadas con el Google Calendar de la junta. `origin` dice dónde nació cada fecha, que es
// donde se edita; quitar una fecha la marca y no la borra, para poder quitarla también en Google.
export const boardCalendarEvent = pgTable(
  "board_calendar_event",
  {
    id: id(),
    title: text().notNull(),
    area: text()
      .$type<
        | "BOARD"
        | "PRESIDENT"
        | "VP_ADMIN"
        | "VP_FINANCE"
        | "VP_PUBLIC_RELATIONS"
        | "VP_COMMUNICATIONS"
        | "VP_GH"
      >()
      .notNull()
      .default("BOARD"),
    startsAt: timestampTz().notNull(),
    endsAt: timestampTz().notNull(),
    allDay: boolean().notNull().default(false),
    location: text().notNull().default(""),
    description: text().notNull().default(""),
    origin: text().$type<"CASA" | "GOOGLE">().notNull().default("CASA"),
    googleEventId: text(),
    googleHtmlLink: text(),
    createdById: text().references(() => person.id, { onDelete: "set null" }),
    updatedById: text().references(() => person.id, { onDelete: "set null" }),
    cancelledAt: timestampTz(),
    syncedAt: timestampTz(),
    /** El último error al escribir en Google; vacío si quedó al día. */
    syncError: text().notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("board_calendar_event_google_unique").on(t.googleEventId),
    index("board_calendar_event_starts_idx").on(t.startsAt),
    check(
      "board_calendar_event_area_known",
      sql`${t.area} in ('BOARD', 'PRESIDENT', 'VP_ADMIN', 'VP_FINANCE', 'VP_PUBLIC_RELATIONS', 'VP_COMMUNICATIONS', 'VP_GH')`,
    ),
    check("board_calendar_event_origin_known", sql`${t.origin} in ('CASA', 'GOOGLE')`),
    check("board_calendar_event_ends_after_start", sql`${t.endsAt} >= ${t.startsAt}`),
    check(
      "board_calendar_event_google_origin_has_id",
      sql`${t.origin} <> 'GOOGLE' or ${t.googleEventId} is not null`,
    ),
  ],
);

// Hasta dónde leyó la casa el Google Calendar de la junta: una sola fila.
export const boardCalendarSync = pgTable("board_calendar_sync", {
  id: text().primaryKey(),
  lastPulledAt: timestampTz(),
  lastError: text().notNull().default(""),
  updatedAt: updatedAt(),
});
