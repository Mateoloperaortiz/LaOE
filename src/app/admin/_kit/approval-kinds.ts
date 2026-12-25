// Los tipos de aval de la junta en el orden de T-5084 (ADR-195).
export const APPROVAL_KINDS = [
  "EVENT",
  "SANCTION",
  "CANDIDACY",
  "TRANSFER",
  "EXTRAORDINARY",
  "PURCHASE",
  "CONTRACT",
  "CREATIVE",
  "ORDINARY",
] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

/** El parámetro de la URL que abre la ficha de cada tipo. */
export const APPROVAL_PARAMS = {
  EVENT: "aval",
  SANCTION: "falta",
  CANDIDACY: "postulacion",
  TRANSFER: "finanzas",
  EXTRAORDINARY: "finanzas",
  PURCHASE: "finanzas",
  CONTRACT: "contrato",
  CREATIVE: "pieza",
  ORDINARY: "finanzas",
} as const;

export const approvalHref = (kind: ApprovalKind, id: string) =>
  `/admin/avales?${APPROVAL_PARAMS[kind]}=${id}`;
