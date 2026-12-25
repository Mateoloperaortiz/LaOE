import type { Notice } from "@/modules/permanence";
import { t } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";

// Avisos de permanencia en Mi OE (ADR-036): los mismos textos del push, con título y cuerpo unidos.

const NOTICE_TEXTS = {
  MID_TERM: "T-184",
  CLOSING_WARNING: "T-185",
  NO_ALCANZA: "T-186",
  EVALUATIONS_PENDING: "T-188",
  EVALUATION_WINDOW_OPENED: "T-168",
  EVALUATION_WINDOW_CLOSED: "T-707",
  TERM_CLOSED: "T-187",
} as const;

export function noticeKey(notice: Notice): string {
  return `${notice.kind}-${notice.committeeId ?? notice.occasionId ?? ""}`;
}

export function isUrgentNotice({ kind }: Notice): boolean {
  return kind === "NO_ALCANZA" || kind === "MANDATORY_ASSEMBLY";
}

/** Los avisos para quien evalúa, que llevan a sus evaluaciones. */
export function asksForEvaluation({ kind }: Notice): boolean {
  return kind === "EVALUATIONS_PENDING" || kind === "EVALUATION_WINDOW_OPENED";
}

/** Una fecha del aviso: con hora si es un instante; un día civil, sin ella. */
function noticeDate(value: string | number | undefined): string {
  if (typeof value !== "string") return "";
  return value.includes("T")
    ? formatDateTime(new Date(value))
    : formatDate(new Date(`${value}T12:00:00Z`));
}

/** Texto de un aviso: título y cuerpo de T-183 a T-188 unidos con un punto. */
export function noticeText(notice: Notice, committeeNames: ReadonlyMap<string, string>): string {
  if (notice.kind === "MANDATORY_ASSEMBLY") {
    const startsAt = new Date(String(notice.values.fecha));
    const [día, hora] = formatDateTime(startsAt).split(", ");
    return t("T-183", {
      día: día ?? formatDate(startsAt),
      hora: hora ?? "",
      lugar: String(notice.values.lugar ?? notice.values.asamblea ?? ""),
    }).replace(" · ", ". ");
  }
  return t(NOTICE_TEXTS[notice.kind], {
    ...notice.values,
    comité: notice.committeeId ? (committeeNames.get(notice.committeeId) ?? "") : "",
    fecha: noticeDate(notice.values.fecha),
  }).replace(" · ", ". ");
}
