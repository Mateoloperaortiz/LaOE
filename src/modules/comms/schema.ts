import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  pgView,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, id, timestampTz, updatedAt } from "@/db/columns";
import { boardApprovalStatus } from "@/db/enums";
import { eventEdition } from "@/modules/events/schema";
import { session } from "@/modules/identity/schema";
import { occasion, sportMatchFollower } from "@/modules/participation/schema";
import { committee, committeeRoleAssignment, person, segment } from "@/modules/people/schema";

import { term } from "@/modules/terms/schema";

// Comunicaciones (ADR-015, ADR-023, ADR-038): registro de todo envío a una persona, suscripciones
// push y preferencias, plantillas de correo y campañas por segmento con su audiencia congelada.

export const messageChannel = pgEnum("message_channel", ["EMAIL", "PUSH"]);
export const creativeApproval = pgTable(
  "creative_approval",
  {
    id: id(),
    // ADR-223. Cada archivo pertenece a un solo comité o a una edición de macroevento.
    committeeId: text().references(() => committee.id),
    editionId: text().references(() => eventEdition.id),
    title: text().notNull(),
    /** Nulo para la cartelera del comité. Los demás canales propios se identifican por su nombre. */
    channel: text(),
    /** El nombramiento identifica el feed que acompaña el CCM, incluso si otra persona lo publica. */
    marketingAssignmentId: text().references(() => committeeRoleAssignment.id, {
      onDelete: "set null",
    }),
    marketingDirectorId: text().references(() => person.id, { onDelete: "set null" }),
    marketingTermId: text().references(() => term.id),
    channelVerified: boolean().notNull().default(false),
    caption: text().notNull().default(""),
    fileName: text().notNull(),
    digest: text().notNull(),
    status: boardApprovalStatus().notNull().default("PENDING"),
    requestedAt: createdAt(),
    requestedById: text().references(() => person.id, { onDelete: "set null" }),
    decidedAt: timestampTz(),
    decidedById: text().references(() => person.id, { onDelete: "set null" }),
    decidedAs: text().$type<"HOLDER" | "PRESIDENCY">(),
    decisionNote: text().notNull().default(""),
    publishedAt: timestampTz(),
    publishedById: text().references(() => person.id, { onDelete: "set null" }),
  },
  (t) => [
    index("creative_mentoring_order_idx").on(
      t.marketingTermId,
      t.marketingAssignmentId,
      t.publishedAt,
      t.id,
    ),
    index("creative_approval_edition_idx").on(t.editionId, t.requestedAt),
    check("creative_approval_owner", sql`num_nonnulls(${t.committeeId},${t.editionId}) = 1`),
    check(
      "creative_approval_edition_channel",
      sql`
      ${t.editionId} is null or (
        ${t.channel} is not null and length(trim(${t.channel})) >= 2
        and ${t.marketingAssignmentId} is null and ${t.marketingDirectorId} is null and ${t.marketingTermId} is null
      )
    `,
    ),
    index("creative_approval_committee_idx").on(t.committeeId, t.requestedAt),
    index("creative_approval_queue_idx").on(t.status, t.requestedAt),
    check("creative_approval_digest", sql`${t.digest} ~ '^[a-f0-9]{64}$'`),
    check(
      "creative_approval_publication",
      sql`${t.publishedAt} is null or ${t.status} = 'APPROVED'`,
    ),
    check(
      "creative_approval_decision",
      sql`
      (${t.status} = 'PENDING' and ${t.decidedAt} is null and ${t.decidedAs} is null)
      or (${t.status} <> 'PENDING' and ${t.decidedAt} is not null and
          ${t.decidedAs} is not null and ${t.decidedAs} in ('HOLDER','PRESIDENCY'))
    `,
    ),
  ],
);
export const messageStatus = pgEnum("message_status", ["SENT", "FAILED"]);
export const messageKind = pgEnum("message_kind", [
  "TRANSACTIONAL",
  "ANNOUNCEMENT",
  "POINTS",
  "REMINDER",
  "SURVEY",
  "CAMPAIGN",
  "WORDLE",
  "GAMER_STREAK",
]);
export const campaignStatus = pgEnum("campaign_status", [
  "DRAFT",
  "SCHEDULED",
  "SENDING",
  "SENT",
  "CANCELLED",
]);
export const recipientStatus = pgEnum("recipient_status", ["PENDING", "SENT", "FAILED", "SKIPPED"]);
export const skipReason = pgEnum("skip_reason", [
  "NO_EMAIL",
  "OPTED_OUT",
  "NO_CONSENT",
  "CANCELLED",
  // Se anonimizó después de congelar la audiencia: el lote la omite antes de su correo (ADR-115 regla 7).
  "ANONYMIZED",
]);

// Plantilla de correo: Markdown con variables por persona (ADR-038 regla 8).
export const emailTemplate = pgTable(
  "email_template",
  {
    id: id(),
    slug: text().notNull(),
    name: text().notNull(),
    subject: text().notNull(),
    body: text().notNull().default(""), // Markdown
    createdById: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("email_template_slug_unique").on(t.slug),
    check("email_template_slug_format", sql`${t.slug} ~ '^[a-z0-9-]{2,60}$'`),
  ],
);

// Campaña: una plantilla a un segmento, en lotes por minuto; la audiencia se congela al arrancar.
export const campaign = pgTable(
  "campaign",
  {
    id: id(),
    name: text().notNull(),
    templateId: text()
      .notNull()
      .references(() => emailTemplate.id, { onDelete: "restrict" }),
    segmentId: text()
      .notNull()
      .references(() => segment.id, { onDelete: "restrict" }),
    status: campaignStatus().notNull().default("DRAFT"),
    scheduledAt: timestampTz(),
    startedAt: timestampTz(),
    finishedAt: timestampTz(),
    totalCount: integer().notNull().default(0),
    sentCount: integer().notNull().default(0),
    failedCount: integer().notNull().default(0),
    skippedCount: integer().notNull().default(0),
    createdById: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("campaign_status_idx").on(t.status, t.scheduledAt),
    check(
      "campaign_scheduled_has_date",
      sql`${t.status} not in ('SCHEDULED', 'SENDING', 'SENT') or ${t.scheduledAt} is not null`,
    ),
  ],
);

export const message = pgTable(
  "message",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    channel: messageChannel().notNull(),
    kind: messageKind().notNull().default("TRANSACTIONAL"),
    campaignId: text().references(() => campaign.id, { onDelete: "set null" }),
    subject: text().notNull(),
    status: messageStatus().notNull(),
    provider: text().notNull(), // console, resend, ses, webpush
    providerId: text(),
    error: text(),
    // Clave de la notificación: una fila por persona y clave hace idempotente al bus (ADR-038 regla 2),
    // al lote de una campaña, que registra cada correo con `campaign:<id>` (ADR-115 regla 2), y al
    // correo de un evento, con `event:<id del outbox>:<código del texto>` (ADR-115 regla 8).
    dedupeKey: text(),
    sentAt: timestampTz(),
    createdAt: createdAt(),
  },
  (t) => [
    index("message_person_idx").on(t.personId, t.createdAt),
    index("message_provider_idx").on(t.provider, t.createdAt),
    index("message_kind_idx").on(t.kind, t.createdAt),
    index("message_campaign_idx").on(t.campaignId),
    uniqueIndex("message_person_dedupe_unique")
      .on(t.personId, t.dedupeKey)
      .where(sql`${t.dedupeKey} is not null`),
  ],
);

// Destinatario de una campaña con su estado; se decide al arrancar y se actualiza por lote. El lote
// que lo va a enviar lo reclama en `claimedAt` y el reclamo vence (ADR-115 regla 1): `PENDING` con
// reclamo vigente es «un lote lo tiene»; el estado no cambia hasta que hay un resultado.
export const campaignRecipient = pgTable(
  "campaign_recipient",
  {
    id: id(),
    campaignId: text()
      .notNull()
      .references(() => campaign.id, { onDelete: "cascade" }),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    status: recipientStatus().notNull().default("PENDING"),
    skipReason: skipReason(),
    messageId: text().references(() => message.id, { onDelete: "set null" }),
    sentAt: timestampTz(),
    claimedAt: timestampTz(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("campaign_recipient_unique").on(t.campaignId, t.personId),
    index("campaign_recipient_status_idx").on(t.campaignId, t.status, t.createdAt),
    check(
      "campaign_recipient_skip_reason",
      sql`(${t.status} = 'SKIPPED') = (${t.skipReason} is not null)`,
    ),
  ],
);

// Un dispositivo de una persona (ADR-038 regla 5): endpoint del servicio de push y claves del navegador.
export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    endpoint: text().notNull(),
    p256dh: text(),
    auth: text(),
    nativePlatform: text("native_platform", { enum: ["ios", "android"] }),
    nativeToken: text("native_token"),
    nativeSessionId: text("native_session_id").references(() => session.id, {
      onDelete: "cascade",
    }),
    userAgent: text(),
    createdAt: createdAt(),
    lastSeenAt: timestampTz().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("push_subscription_endpoint_unique").on(t.endpoint),
    index("push_subscription_person_idx").on(t.personId),
    uniqueIndex("push_subscription_native_session_unique").on(t.nativeSessionId),
    check(
      "push_subscription_transport",
      sql`(
      ${t.nativePlatform} is null and ${t.nativeToken} is null and ${t.nativeSessionId} is null and
      ${t.p256dh} is not null and ${t.auth} is not null
    ) or (
      ${t.nativePlatform} is not null and ${t.nativePlatform} in ('ios','android') and
      ${t.nativeToken} is not null and ${t.nativeSessionId} is not null and ${t.p256dh} is null and ${t.auth} is null
    )`,
    ),
  ],
);

/** Estado que necesita el repartidor de push de la sesión referenciada por el dispositivo. */
export const nativePushValidity = pgView("native_push_validity", {
  subscriptionId: text("id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
}).as(
  // El SQL de la vista se construye al importar. La FK de sesión y los esquemas se inicializan por separado.
  sql`select "push_subscription"."id", "session"."expires_at" from "push_subscription" inner join "session" on ("session"."id" = "push_subscription"."native_session_id" and "session"."person_id" = "push_subscription"."person_id")`,
);

// Una persona habilita el marcador para este partido en este teléfono (ADR-213).
export const sportSurfaceDevice = pgTable(
  "sport_surface_device",
  {
    id: id(),
    matchId: text()
      .notNull()
      .references(() => occasion.id, { onDelete: "cascade" }),
    sessionId: text()
      .notNull()
      .references(() => session.id, { onDelete: "cascade" }),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    kind: text().$type<"ios-start" | "ios-update" | "android">().notNull(),
    token: text().notNull(),
    registrationKey: text(),
    deliveredVersion: integer().notNull().default(-1),
    pushedAt: timestampTz(),
  },
  (t) => [
    uniqueIndex("sport_surface_session_match_unique").on(t.sessionId, t.matchId),
    uniqueIndex("sport_surface_token_match_unique").on(t.token, t.matchId),
    index("sport_surface_match_idx").on(t.matchId),
    foreignKey({
      columns: [t.matchId, t.personId],
      foreignColumns: [sportMatchFollower.matchId, sportMatchFollower.personId],
    }).onDelete("cascade"),
  ],
);

export const sportSurfaceValidity = pgView("sport_surface_validity", {
  deviceId: text("id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
}).as(
  sql`select "sport_surface_device"."id", "session"."expires_at" from "sport_surface_device" inner join "session" on ("session"."id" = "sport_surface_device"."session_id" and "session"."person_id" = "sport_surface_device"."person_id") inner join "person" on "person"."id" = "session"."person_id" where ("person"."sessions_revoked_at" is null or "session"."created_at" > "person"."sessions_revoked_at")`,
);

// Resultado por dispositivo de un aviso (ADR-144). FAILED + retryable también reserva el dispositivo
// antes del primer intento. Quitar la suscripción conserva el resultado, sin conservar sus claves.
export const pushDelivery = pgTable(
  "push_delivery",
  {
    id: id(),
    messageId: text()
      .notNull()
      .references(() => message.id, { onDelete: "cascade" }),
    subscriptionId: text().references(() => pushSubscription.id, { onDelete: "set null" }),
    status: messageStatus().notNull().default("FAILED"),
    retryable: boolean().notNull().default(true),
    error: text(),
    sentAt: timestampTz(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("push_delivery_message_subscription_unique").on(t.messageId, t.subscriptionId),
    index("push_delivery_subscription_idx").on(t.subscriptionId),
    check(
      "push_delivery_sent_result",
      sql`(${t.status} = 'SENT') = (${t.sentAt} is not null) and (${t.status} != 'SENT' or not ${t.retryable})`,
    ),
  ],
);

// Qué quiere recibir cada persona; el aviso gamer se activa expresamente (ADR-131).
export const notificationPreference = pgTable(
  "notification_preference",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    emailCampaigns: boolean().notNull().default(true),
    pushAnnouncements: boolean().notNull().default(true),
    pushPoints: boolean().notNull().default(true),
    pushReminders: boolean().notNull().default(true),
    // Los dos avisos diarios conservan interruptores independientes (ADR-074 y ADR-131).
    pushWordle: boolean().notNull().default(true),
    pushGamerStreak: boolean().notNull().default(false),
    unsubscribeToken: text().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("notification_preference_person_unique").on(t.personId),
    uniqueIndex("notification_preference_token_unique").on(t.unsubscribeToken),
  ],
);

/**
 * Un aviso del centro de Mi OE (ADR-166): lo que le llegó a la persona por el bus de notificaciones o
 * por una campaña, para que lo vuelva a leer. Dura 90 días (`pruneInbox`). Uno por persona y clave:
 * volver a entregar un pedido no lo duplica. El enlace es un camino de la casa o nada.
 */
export const inboxItem = pgTable(
  "inbox_item",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    kind: messageKind().notNull(),
    title: text().notNull(),
    body: text().notNull().default(""),
    href: text(),
    dedupeKey: text().notNull(),
    readAt: timestampTz(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("inbox_item_person_key_idx").on(t.personId, t.dedupeKey),
    index("inbox_item_person_created_idx").on(t.personId, t.createdAt),
    index("inbox_item_created_idx").on(t.createdAt),
  ],
);

export const creativeFeedback = pgTable(
  "creative_feedback",
  {
    id: id(),
    pieceId: text()
      .notNull()
      .references(() => creativeApproval.id, { onDelete: "cascade" }),
    authorId: text().references(() => person.id, { onDelete: "set null" }),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("creative_feedback_piece_idx").on(t.pieceId, t.createdAt)],
);

// ADR-222. La formación se conserva a lo largo del año aunque cambie el semestre.
export const marketingWorkshop = pgTable(
  "marketing_workshop",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    workshop: integer().notNull(),
    attendedOn: date().notNull(),
    recordedBy: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("marketing_workshop_attendance_unique").on(t.personId, t.year, t.workshop),
    check("marketing_workshop_number", sql`${t.workshop} between 1 and 5`),
    check("marketing_workshop_year", sql`extract(year from ${t.attendedOn}) = ${t.year}`),
  ],
);
export const marketingCheckin = pgTable(
  "marketing_checkin",
  {
    id: id(),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    termId: text()
      .notNull()
      .references(() => term.id),
    metOn: date().notNull(),
    agreement: text().notNull(),
    recordedBy: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("marketing_checkin_day_unique").on(t.termId, t.personId, t.metOn)],
);
