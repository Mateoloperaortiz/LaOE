import type { DomainEventDefinition, EventPayload } from "@/domain-events/define";
import type { BOOSTER_KINDS } from "@/modules/participation";
import { type CopyLabels, type CopyValues, fillCopy } from "@/shared/copy/format";
import type { InteractionKind } from "../../schema";

// Piezas de la línea de tiempo (02-crm.md, ADR-084). Una regla dice cómo se cuenta UN tipo de evento: su
// contrato y una función que recibe el payload ya tipado. Sin I/O: los nombres de términos, comités y
// cargos llegan por `lookup` y los textos por `labels` (T-458 y catálogos).

export interface TimelineLabels {
  /** Los dieciséis textos de T-458, en orden. */
  texts: string[];
  /** Los textos de participación de T-667, en orden. */
  participationTexts: string[];
  partialAttendanceText: string;
  /** El nombre de cada tipo de booster de T-2451, por valor (ADR-067); los usa booster.granted. */
  boosterNames: CopyLabels<(typeof BOOSTER_KINDS)[number]>;
  /** Los textos de permanencia de T-832, en orden. */
  permanenceTexts: string[];
  /** Los textos de admisión, aliados y contactos de T-1046, en orden. */
  crmTexts: string[];
  /** El pedido de retiro de un comité por su dirección, T-2171 (ADR-058). */
  directionTexts: string[];
  /** Sanción registrada y revocada, T-2234, y los tipos de T-2229 (ADR-060). */
  sanctionTexts: string[];
  sanctionKinds: Record<string, string>;
  /** Las etapas de la persona de T-1047, en el orden del modelo. */
  stages: Record<string, string>;
  /** Los estados de una solicitud de T-876, en el orden del modelo. */
  requestStatuses: Record<string, string>;
  /** Los estados de una inscripción a convocatoria de T-899, en el orden del modelo. */
  callEntryStatuses: Record<string, string>;
  /** Las decisiones del cierre de T-802, en el orden del modelo. */
  decisions: Record<string, string>;
  statuses: Record<string, string>;
  appointmentKinds: Record<string, string>;
  permissions: Record<string, string>;
  purposes: Record<string, string>;
  fields: Record<string, string>;
}

export interface TimelineLookup {
  termCode(id: string): string;
  committeeName(id: string): string;
  roleLabel(code: string): string;
}

export interface TimelineEntry {
  personId: string | null;
  /** Sujeto alternativo: una organización (notas y tarjetas de patrocinio). */
  organizationId: string | null;
  actorId: string | null;
  kind: InteractionKind;
  summary: string;
  metadata: Record<string, unknown>;
}

/** Lo que decide una regla; el sujeto, el actor y el tipo del evento los pone `entryFor`. */
export interface TimelineDraft {
  kind: InteractionKind;
  summary: string;
  metadata?: Record<string, unknown>;
}

interface TimelineTools {
  labels: TimelineLabels;
  lookup: TimelineLookup;
}

export interface TimelineRule {
  readonly definition: DomainEventDefinition;
  /** `payload` ya pasó por el contrato: lo valida `onEvent` en el job y `summarizeEvent` en las pruebas. */
  draft(payload: unknown, tools: TimelineTools): TimelineDraft | null;
}

/** Ata una regla a su contrato: dentro de `draft` el payload tiene el tipo del evento. */
export function rule<Definition extends DomainEventDefinition>(
  definition: Definition,
  draft: (payload: EventPayload<Definition>, tools: TimelineTools) => TimelineDraft | null,
): TimelineRule {
  return {
    definition,
    draft: (payload, tools) => draft(payload as EventPayload<Definition>, tools),
  };
}

export function label(map: Record<string, string>, key: string): string {
  return map[key] ?? key;
}

/** El texto `index` de una lista del inventario, con sus variables puestas. */
export function textAt(texts: readonly string[], index: number, values: CopyValues = {}): string {
  return fillCopy(texts[index] ?? "", values);
}

/** El sujeto y el actor se leen igual en todos los eventos; no todos traen los tres campos. */
export function subjectOf(payload: unknown): {
  personId: string | null;
  organizationId: string | null;
  actorId: string | null;
} {
  const fields = (payload ?? {}) as Record<string, unknown>;
  const text = (key: string) => {
    const value = fields[key];
    return typeof value === "string" && value ? value : null;
  };
  return {
    personId: text("personId"),
    organizationId: text("organizationId"),
    actorId: text("actorId"),
  };
}
