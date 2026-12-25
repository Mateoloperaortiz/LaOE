import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, id, timestampTz, updatedAt } from "@/db/columns";
import { boardApprovalStatus } from "@/db/enums";
import { eventEdition } from "@/modules/events/schema";
import { committee, person } from "@/modules/people/schema";
import { term } from "@/modules/terms/schema";

// Presupuesto del comité (ADR-059 con las enmiendas de ADR-060 regla 12): presupuesto ordinario anual
// o extraordinario, aprobado por Desarrollo Estudiantil y la Vicepresidencia Financiera antes de
// abrirse (Regl. art. 51), rubros, presolicitud mensual (Est. art. 38.3), aval de evento (Regl. art.
// 35 par. 1), gastos y traslados ligados al aval. Montos en pesos con dos decimales.

/** Lo que la VP recibió, incluso si después cambia el nombre o desaparece un rubro. */
export type BudgetProposal =
  | {
      kind: "PURCHASE";
      lineId: string;
      lineName: string;
      plannedOn: string;
      amount: number;
      description: string;
      supplier: string;
      approvalId?: string;
      eventTitle?: string;
    }
  | {
      kind: "TRANSFER";
      fromLineId: string;
      fromName: string;
      toLineId: string;
      toName: string;
      amount: number;
      reason: string;
      approvalId: string;
      eventTitle: string;
      eventOn: string;
    }
  | {
      kind: "EXTRAORDINARY";
      title: string;
      submittedOn: string;
      notes: string;
      lines: { id: string; name: string; assigned: number }[];
    }
  | {
      /** El aval de la VP para el presupuesto ordinario en borrador (ADR-208). */
      kind: "ORDINARY";
      year: number;
      submittedOn: string;
      notes: string;
      lines: { id: string; name: string; assigned: number }[];
    };

export const budgetKind = pgEnum("budget_kind", ["ORDINARY", "EXTRAORDINARY"]);
export const CONTRACT_FILE_SLOTS = ["contract", "legal", "coordinator"] as const;
export type ContractFileSlot = (typeof CONTRACT_FILE_SLOTS)[number];
export type ContractFiles = Record<ContractFileSlot, { name: string; digest: string }>;
export const budgetStatus = pgEnum("budget_status", ["DRAFT", "OPEN", "CLOSED"]);
// Cómo se anuló una compra (ADR-207): el comité retira la pendiente o desiste de la aprobada sin pago, y
// quien decide por la VP Financiera anula la aprobada sin pago. La decisión de la VP no cambia.
export const budgetApprovalCancellation = pgEnum("budget_approval_cancellation", [
  "WITHDRAWN",
  "CANCELLED",
  "REVOKED",
]);
export const eventApprovalStatus = pgEnum("event_approval_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "RETURNED",
]);
// Semáforo de riesgo reputacional del aval (ADR-197 regla 2): lo declara el comité y la Presidencia lo
// puede cambiar.
export const eventRiskLevel = pgEnum("event_risk_level", ["GREEN", "YELLOW", "RED"]);
export const eventApprovalEntryKind = pgEnum("event_approval_entry_kind", [
  "SUBMITTED",
  "RETURNED",
  "RISK_CHANGED",
]);

const money = () => numeric({ precision: 12, scale: 2, mode: "number" });

export const financeContract = pgTable(
  "finance_contract",
  {
    id: id(),
    committeeId: text().references(() => committee.id),
    editionId: text().references(() => eventEdition.id),
    title: text().notNull(),
    supplier: text().notNull(),
    amount: money().notNull(),
    files: jsonb().$type<ContractFiles>().notNull(),
    requestedById: text().references(() => person.id, { onDelete: "set null" }),
    requestedAt: createdAt(),
    status: boardApprovalStatus().notNull().default("PENDING"),
    decidedById: text().references(() => person.id, { onDelete: "set null" }),
    decidedAt: timestampTz(),
    decidedSeat: text().$type<"PRESIDENT" | "VP_FINANCE">(),
    decisionNote: text().notNull().default(""),
  },
  (t) => [
    index("finance_contract_committee_idx").on(t.committeeId, t.requestedAt),
    index("finance_contract_edition_idx").on(t.editionId, t.requestedAt),
    check("finance_contract_scope", sql`num_nonnulls(${t.committeeId}, ${t.editionId}) = 1`),
    index("finance_contract_queue_idx").on(t.status, t.requestedAt),
    check("finance_contract_amount", sql`${t.amount} > 0`),
    check(
      "finance_contract_files",
      sql`jsonb_typeof(${t.files}) = 'object' and ${t.files} ?& array['contract','legal','coordinator']`,
    ),
    check(
      "finance_contract_decision",
      sql`(${t.status} = 'PENDING' and ${t.decidedAt} is null and ${t.decidedSeat} is null) or (${t.status} <> 'PENDING' and ${t.decidedAt} is not null and ${t.decidedSeat} is not null and ${t.decidedSeat} in ('PRESIDENT','VP_FINANCE'))`,
    ),
  ],
);

export const committeeBudget = pgTable(
  "committee_budget",
  {
    id: id(),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    year: integer().notNull(),
    kind: budgetKind().notNull().default("ORDINARY"),
    /** Actividad no prevista que cubre un extraordinario (Regl. art. 51.2); vacío en el ordinario. */
    title: text().notNull().default(""),
    status: budgetStatus().notNull().default("DRAFT"),
    notes: text().notNull().default(""),
    /** Cuándo lo presentó el comité (Regl. art. 51.1 y 66). */
    submittedOn: date({ mode: "string" }),
    studentDevelopmentApprovedOn: date({ mode: "string" }),
    vpFinanceApprovedOn: date({ mode: "string" }),
    /** Sanción por presentación tardía (Regl. art. 67): descuento sobre lo asignado, con motivo. */
    sanctionPercent: numeric({ precision: 5, scale: 2, mode: "number" }).notNull().default(0),
    sanctionReason: text().notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("committee_budget_ordinary_unique")
      .on(t.committeeId, t.year)
      .where(sql`${t.kind} = 'ORDINARY'`),
    index("committee_budget_committee_idx").on(t.committeeId, t.year),
    check("committee_budget_year_range", sql`${t.year} between 2000 and 2100`),
    check(
      "committee_budget_open_approved",
      sql`${t.status}::text <> 'OPEN' or (${t.studentDevelopmentApprovedOn} is not null and ${t.vpFinanceApprovedOn} is not null)`,
    ),
    check("committee_budget_sanction_range", sql`${t.sanctionPercent} between 0 and 100`),
    check(
      "committee_budget_extraordinary_title",
      sql`${t.kind}::text <> 'EXTRAORDINARY' or ${t.title} <> ''`,
    ),
  ],
);

export const budgetLine = pgTable(
  "budget_line",
  {
    id: id(),
    budgetId: text()
      .notNull()
      .references(() => committeeBudget.id, { onDelete: "cascade" }),
    name: text().notNull(),
    assigned: money().notNull().default(0),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("budget_line_budget_idx").on(t.budgetId, t.sortOrder),
    check("budget_line_assigned_positive", sql`${t.assigned} >= 0`),
  ],
);

// Aval de evento (Regl. art. 36 par. 1; Est. art. 23.11 y 36.3): lo pide el comité y lo decide la
// Presidencia antes de ejecutar, difundir o comprar; los gastos y traslados del evento se ligan aquí.
// La Presidencia lo puede devolver con comentarios y el comité envía una versión nueva (ADR-197 regla
// 1): la fila guarda la versión vigente y `event_approval_entry`, la historia.
export const eventApproval = pgTable(
  "event_approval",
  {
    id: id(),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    budgetId: text().references(() => committeeBudget.id, { onDelete: "set null" }),
    editionId: text().references(() => eventEdition.id, { onDelete: "set null" }),
    title: text().notNull(),
    description: text().notNull().default(""),
    eventOn: date({ mode: "string" }).notNull(),
    status: eventApprovalStatus().notNull().default("PENDING"),
    /** La versión vigente: sube cada vez que el comité reenvía un aval devuelto. */
    version: integer().notNull().default(1),
    /** Nulo solo en los avales pedidos antes del semáforo. */
    riskLevel: eventRiskLevel(),
    riskJustification: text().notNull().default(""),
    requestedById: text().references(() => person.id, { onDelete: "set null" }),
    requestedAt: createdAt(),
    decidedById: text().references(() => person.id, { onDelete: "set null" }),
    decidedAt: timestampTz(),
    decisionNote: text().notNull().default(""),
  },
  (t) => [
    index("event_approval_committee_idx").on(t.committeeId, t.status),
    check(
      "event_approval_decided_consistent",
      sql`(${t.status}::text in ('APPROVED', 'REJECTED')) = (${t.decidedAt} is not null)`,
    ),
    check("event_approval_version_positive", sql`${t.version} >= 1`),
  ],
);

// La historia del aval (ADR-197 regla 1): cada versión enviada con lo que decía, cada devolución con sus
// comentarios y cada cambio de semáforo con su motivo. Solo se agrega.
export const eventApprovalEntry = pgTable(
  "event_approval_entry",
  {
    id: id(),
    approvalId: text()
      .notNull()
      .references(() => eventApproval.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    kind: eventApprovalEntryKind().notNull(),
    /** Lo que decía la versión enviada; vacío en las devoluciones y los cambios de semáforo. */
    title: text().notNull().default(""),
    description: text().notNull().default(""),
    eventOn: date({ mode: "string" }),
    /** El nivel declarado en una versión, o el nuevo en un cambio de semáforo. */
    riskLevel: eventRiskLevel(),
    riskJustification: text().notNull().default(""),
    /** Los comentarios de una devolución o el motivo de un cambio de semáforo. */
    note: text().notNull().default(""),
    authorId: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("event_approval_entry_approval_idx").on(t.approvalId, t.createdAt),
    check(
      "event_approval_entry_submitted_snapshot",
      sql`${t.kind}::text <> 'SUBMITTED' or ${t.eventOn} is not null`,
    ),
    check(
      "event_approval_entry_risk_changed_level",
      sql`${t.kind}::text <> 'RISK_CHANGED' or ${t.riskLevel} is not null`,
    ),
  ],
);

// Presolicitud mensual del Financiero (Est. art. 38.3 y par. 1): sin ella no hay acceso ese mes.
export const budgetPrerequest = pgTable(
  "budget_prerequest",
  {
    id: id(),
    budgetId: text()
      .notNull()
      .references(() => committeeBudget.id, { onDelete: "cascade" }),
    month: text().notNull(),
    submittedOn: date({ mode: "string" }).notNull(),
    submittedById: text().references(() => person.id, { onDelete: "set null" }),
    notes: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("budget_prerequest_month_unique").on(t.budgetId, t.month),
    check("budget_prerequest_month_format", sql`${t.month} ~ '^[0-9]{4}-[0-9]{2}$'`),
  ],
);

export const budgetExpense = pgTable(
  "budget_expense",
  {
    id: id(),
    budgetId: text()
      .notNull()
      .references(() => committeeBudget.id, { onDelete: "cascade" }),
    lineId: text()
      .notNull()
      .references(() => budgetLine.id),
    approvalId: text().references(() => eventApproval.id, { onDelete: "set null" }),
    spentOn: date({ mode: "string" }).notNull(),
    amount: money().notNull(),
    description: text().notNull(),
    /** Proveedor de la lista de la Universidad (Regl. art. 52): dato, no validación. */
    supplier: text().notNull().default(""),
    registeredById: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("budget_expense_budget_idx").on(t.budgetId, t.spentOn),
    check("budget_expense_amount_positive", sql`${t.amount} > 0`),
  ],
);

export const budgetTransfer = pgTable(
  "budget_transfer",
  {
    id: id(),
    budgetId: text()
      .notNull()
      .references(() => committeeBudget.id, { onDelete: "cascade" }),
    fromLineId: text()
      .notNull()
      .references(() => budgetLine.id),
    toLineId: text()
      .notNull()
      .references(() => budgetLine.id),
    approvalId: text().references(() => eventApproval.id, { onDelete: "set null" }),
    amount: money().notNull(),
    reason: text().notNull(),
    registeredById: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("budget_transfer_budget_idx").on(t.budgetId, t.createdAt),
    check("budget_transfer_amount_positive", sql`${t.amount} > 0`),
    check("budget_transfer_distinct_lines", sql`${t.fromLineId} <> ${t.toLineId}`),
  ],
);

/** Propuesta y decisión de la VP, con el movimiento que se registró a partir del aval. */
export const budgetApproval = pgTable(
  "budget_approval",
  {
    id: id(),
    budgetId: text()
      .notNull()
      .references(() => committeeBudget.id, { onDelete: "cascade" }),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    year: integer().notNull(),
    proposal: jsonb().$type<BudgetProposal>().notNull(),
    status: boardApprovalStatus().notNull().default("PENDING"),
    requestedById: text().references(() => person.id, { onDelete: "set null" }),
    requestedAt: createdAt(),
    decidedById: text().references(() => person.id, { onDelete: "set null" }),
    decidedAt: timestampTz(),
    decidedAs: text(),
    decisionNote: text().notNull().default(""),
    transferId: text().references(() => budgetTransfer.id),
    expenseId: text().references(() => budgetExpense.id),
    /** La anulación de una compra, aparte de la decisión (ADR-207). */
    cancellation: budgetApprovalCancellation(),
    cancelledById: text().references(() => person.id, { onDelete: "set null" }),
    /** Solo en la anulación de quien decide: la titular o la Presidencia supliendo. */
    cancelledAs: text().$type<"HOLDER" | "PRESIDENCY">(),
    cancelledAt: timestampTz(),
    cancellationNote: text().notNull().default(""),
  },
  (t) => [
    index("budget_approval_queue_idx").on(t.status, t.requestedAt),
    index("budget_approval_budget_idx").on(t.budgetId, t.committeeId, t.requestedAt),
    uniqueIndex("budget_approval_transfer_unique").on(t.transferId),
    uniqueIndex("budget_approval_expense_unique").on(t.expenseId),
    check(
      "budget_approval_kind",
      sql`${t.proposal}->>'kind' in ('TRANSFER','EXTRAORDINARY','PURCHASE','ORDINARY')`,
    ),
    check(
      "budget_approval_purchase_paid",
      sql`${t.expenseId} is null or (${t.status} = 'APPROVED' and ${t.proposal}->>'kind' = 'PURCHASE')`,
    ),
    check("budget_approval_decision", sql`(${t.status} = 'PENDING') = (${t.decidedAt} is null)`),
    check(
      "budget_approval_authority",
      sql`(${t.status} = 'PENDING' and ${t.decidedAs} is null) or (${t.status} <> 'PENDING' and ${t.decidedAs} is not null and ${t.decidedAs} in ('HOLDER','PRESIDENCY'))`,
    ),
    check(
      "budget_approval_posted",
      sql`(${t.status} = 'APPROVED' and ${t.proposal}->>'kind' = 'TRANSFER') = (${t.transferId} is not null)`,
    ),
    check(
      "budget_approval_cancellation_complete",
      sql`(${t.cancellation} is null) = (${t.cancelledAt} is null)`,
    ),
    check(
      "budget_approval_cancellation_state",
      sql`${t.cancellation} is null or (${t.proposal}->>'kind' = 'PURCHASE' and ${t.expenseId} is null and ((${t.cancellation} = 'WITHDRAWN' and ${t.status} = 'PENDING') or (${t.cancellation} in ('CANCELLED','REVOKED') and ${t.status} = 'APPROVED')))`,
    ),
    check(
      "budget_approval_cancellation_authority",
      sql`(${t.cancellation} is not null and ${t.cancellation} = 'REVOKED') = (${t.cancelledAs} is not null) and (${t.cancelledAs} is null or ${t.cancelledAs} in ('HOLDER','PRESIDENCY'))`,
    ),
  ],
);

// Acompañamiento de compras (ADR-220). Las cotizaciones no son avales ni movimientos del presupuesto.
export const quoteReviewer = pgEnum("quote_reviewer", ["CAF", "VP_FINANCE"]);
export const quoteFeedback = pgEnum("quote_feedback", ["REVIEWED", "CHANGES"]);
export const supplierAspect = pgEnum("supplier_aspect", [
  "DELIVERY",
  "QUALITY",
  "SERVICE",
  "VALUE",
]);
export const supplierExperience = pgEnum("supplier_experience", [
  "RECOMMEND",
  "CAUTION",
  "NEUTRAL",
]);

export const financeCompanion = pgTable(
  "finance_companion",
  {
    id: id(),
    termId: text()
      .notNull()
      .references(() => term.id),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    personId: text()
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("finance_companion_committee_uq").on(t.termId, t.committeeId),
    index("finance_companion_actor_idx").on(t.termId, t.personId),
  ],
);

// Cada reenvío conserva una copia de la versión anterior y sus revisiones. Solo una versión vigente.
export const financeQuote = pgTable(
  "finance_quote",
  {
    id: id(),
    committeeId: text()
      .notNull()
      .references(() => committee.id),
    eventId: text()
      .notNull()
      .references(() => eventApproval.id),
    eventTitle: text().notNull(),
    eventOn: date({ mode: "string" }).notNull(),
    lineId: text()
      .notNull()
      .references(() => budgetLine.id),
    seriesId: text().notNull(),
    version: integer().notNull().default(1),
    supplier: text().notNull(),
    concept: text().notNull(),
    amount: money().notNull(),
    supportUrl: text().notNull(),
    submittedById: text().references(() => person.id, { onDelete: "set null" }),
    submittedAt: createdAt(),
    supersededAt: timestampTz(),
  },
  (t) => [
    uniqueIndex("finance_quote_version_uq").on(t.seriesId, t.version),
    uniqueIndex("finance_quote_current_uq").on(t.seriesId).where(sql`${t.supersededAt} is null`),
    index("finance_quote_scope_idx").on(t.committeeId, t.eventId, t.lineId),
    index("finance_quote_line_idx").on(t.lineId),
    check("finance_quote_positive", sql`${t.amount} > 0 and ${t.version} > 0`),
  ],
);

export const financeQuoteReview = pgTable(
  "finance_quote_review",
  {
    id: id(),
    quoteId: text()
      .notNull()
      .references(() => financeQuote.id),
    role: quoteReviewer().notNull(),
    feedback: quoteFeedback().notNull(),
    note: text().notNull(),
    authorId: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("finance_quote_review_role_uq").on(t.quoteId, t.role),
    uniqueIndex("finance_quote_review_author_uq").on(t.quoteId, t.authorId),
  ],
);

// Orientación común para el equipo financiero, sin compartir el expediente privado de un comité.
export const financeSupplierNote = pgTable(
  "finance_supplier_note",
  {
    id: id(),
    supplier: text().notNull(),
    supplierKey: text().notNull(),
    service: text().notNull(),
    occurredOn: date({ mode: "string" }).notNull(),
    aspect: supplierAspect().notNull(),
    experience: supplierExperience().notNull(),
    note: text().notNull(),
    role: quoteReviewer().notNull(),
    authorId: text().references(() => person.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("finance_supplier_history_idx").on(t.supplierKey, t.occurredOn)],
);

// ADR-223. El presupuesto aprobado pertenece a una edición. Un nuevo envío conserva el rechazado.
const editionReview = () => ({
  id: id(),
  editionId: text()
    .notNull()
    .references(() => eventEdition.id),
  requestedById: text()
    .notNull()
    .references(() => person.id),
  requestedAt: createdAt(),
  status: boardApprovalStatus().notNull().default("PENDING"),
  note: text(),
  decidedAt: timestampTz(),
  decidedById: text().references(() => person.id),
  authority: text(),
});
export const editionBudget = pgTable(
  "edition_budget",
  {
    ...editionReview(),
    lines: jsonb().notNull().$type<Array<{ name: string; cents: number }>>(),
    authorizedOn: date(),
    recordedById: text().references(() => person.id),
  },
  (b) => [
    uniqueIndex("edition_budget_current_uq").on(b.editionId).where(sql`${b.status} <> 'REJECTED'`),
    check(
      "edition_budget_lines",
      sql`jsonb_typeof(${b.lines})='array' and jsonb_array_length(${b.lines}) between 1 and 50`,
    ),
  ],
);
export const editionPurchase = pgTable(
  "edition_purchase",
  {
    ...editionReview(),
    budgetId: text()
      .notNull()
      .references(() => editionBudget.id),
    line: text().notNull(),
    title: text().notNull(),
    prerequest: text().notNull(),
    amount: numeric({ precision: 14, scale: 2 }).notNull(),
    paidOn: date(),
    paidById: text().references(() => person.id),
  },
  (p) => [
    index("edition_purchase_budget_idx").on(p.budgetId, p.requestedAt),
    check("edition_purchase_positive", sql`${p.amount} > 0`),
    check(
      "edition_purchase_payment",
      sql`(${p.paidOn} IS NULL) = (${p.paidById} IS NULL) and (${p.paidOn} IS NULL or ${p.status}='APPROVED')`,
    ),
  ],
);
