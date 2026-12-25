// Inhabilidades y topes de cargos (Regl. art. 11 y 27; ADR-060), sin I/O: qué impide nombrar a
// alguien en un cargo directivo de comité o de macroevento en un término.

type HeldRoleKind = "COMMITTEE" | "MACROEVENT";

/** Un cargo directivo vivo: de comité (`scopeId` = comité) o de macroevento (`scopeId` = edición). */
export interface HeldRole {
  kind: HeldRoleKind;
  scopeId: string;
  roleCode: string;
  coDirector: boolean;
}

/** En el orden de T-2281. */
export const INHABILITY_CODES = [
  "OFFICE_BAN",
  "BOARD",
  "NEW_MEMBER",
  "TWO_MACROEVENTS",
  "TWO_GENERAL",
  "TWO_FINANCIERO",
  "MAX_ROLES",
  "NEEDS_CODIRECTION",
] as const;

export type InhabilityCode = (typeof INHABILITY_CODES)[number];

/** Nadie supera dos cargos directivos vivos en el término (Regl. art. 27 par. 3). */
const MAX_LEADERSHIP_ROLES = 2;

interface InhabilityInput {
  /** Cargos vivos que se conservan (sin los del ámbito que se está reemplazando). */
  existing: readonly HeldRole[];
  /** Cargos que se quieren nombrar. */
  wanted: readonly HeldRole[];
  /** Se quiere nombrar en la Junta Directiva (art. 11: junta y mesa no conviven). */
  wantsBoard?: boolean;
  hasBoardAppointment: boolean;
  /** Nuevo en el término (sin reportarse como activo): sin cargo de mesa salvo aval (art. 27.1 y par. 1). */
  isNew: boolean;
  /** Inhabilidad viva para cargos (Anexo 1). */
  officeBan: boolean;
}

function distinctScopes(roles: readonly HeldRole[]): number {
  return new Set(roles.map((role) => role.scopeId)).size;
}

/** Todas las inhabilidades que impiden el nombramiento, en el orden de T-2281; vacío si se puede. */
export function inhabilities(input: InhabilityInput): InhabilityCode[] {
  const { wanted, wantsBoard = false } = input;
  const all = [...input.existing, ...wanted];
  const inCommittees = all.filter((role) => role.kind === "COMMITTEE");
  const wantsCommittee = wanted.some((role) => role.kind === "COMMITTEE");
  const committeesWith = (roleCode: string) =>
    distinctScopes(inCommittees.filter((role) => role.roleCode === roleCode));
  const found: Record<InhabilityCode, boolean> = {
    OFFICE_BAN: input.officeBan,
    BOARD: (wantsBoard && inCommittees.length > 0) || (input.hasBoardAppointment && wantsCommittee),
    NEW_MEMBER: input.isNew && wantsCommittee,
    TWO_MACROEVENTS: distinctScopes(all.filter((role) => role.kind === "MACROEVENT")) > 1,
    TWO_GENERAL: committeesWith("GENERAL") > 1,
    TWO_FINANCIERO: committeesWith("FINANCIERO") > 1,
    MAX_ROLES: all.length > MAX_LEADERSHIP_ROLES,
    NEEDS_CODIRECTION: all.length === MAX_LEADERSHIP_ROLES && !all.some((role) => role.coDirector),
  };
  if (wanted.length > 0) {
    return INHABILITY_CODES.filter((code) => found[code]);
  }
  // Sin cargos que nombrar, los topes no dicen nada: solo se mira lo que impide la junta.
  const boardCodes: InhabilityCode[] = wantsBoard ? ["OFFICE_BAN", "BOARD"] : [];
  return boardCodes.filter((code) => found[code]);
}

/** Las etiquetas de esos códigos, en orden; `labels` trae la de cada código de T-2281 por valor. */
export function inhabilityLabels(
  codes: readonly InhabilityCode[],
  labels: Readonly<Record<string, string>>,
): string[] {
  return codes.map((code) => labels[code] ?? code);
}
