import { listExcuseStates } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  ATTENDANCE_LISTS,
  BOOSTER_KINDS,
  type BoosterKind,
  type BoosterView,
  type CheckInRow,
  canRequestExcuse,
  findCheckIn,
  getOccasion,
  getOccasionByPublicId,
  isCompleteAttendance,
  isPublicId,
  isVoluntaryOccasion,
  listBoostersFor,
  loadGamificationSettings,
  type OccasionRow,
  type SelfCheckInEligibilityDenial,
  type SelfCheckInFacts,
  selfCheckInEligibilityDenial,
} from "@/modules/participation";
import { excuseCell } from "@/modules/participation/admin";
import { getMembershipRef } from "@/modules/people";
import { resolveAlias } from "@/modules/system";
import { getTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatTime } from "@/shared/lib/dates";
import type { CheckInResultCode } from "./submit";

const RESULT_CODES: readonly CheckInResultCode[] = [
  "puntos",
  "registrado",
  "pendiente",
  "repetido",
  "codigo",
  "falta-codigo",
  "cerrado",
  "no-abre",
  "nuevos",
  "inactivo",
  "sin-semestre",
  "no-existe",
  "booster",
];

type CheckInView =
  | { kind: "message"; text: string; success?: boolean; points?: number }
  | { kind: "form"; needsCode: boolean; codeError: string | null; boosterError: string | null };

function existingView(existing: CheckInRow): CheckInView {
  if (
    existing.attendanceExtent === "PARTIAL" &&
    (existing.status === "APPROVED" || existing.status === "EXCUSED")
  ) {
    const lists = tLabels("T-3579", ATTENDANCE_LISTS);
    const listLabel = existing.attendanceList ? lists[existing.attendanceList] : "";
    return {
      kind: "message",
      text: t(existing.status === "EXCUSED" ? "T-3585" : "T-3583", { lista: listLabel }),
    };
  }
  switch (existing.status) {
    case "PENDING":
      return { kind: "message", text: t("T-094") };
    case "REJECTED":
      return { kind: "message", text: t("T-532") };
    case "CANCELLED":
      return { kind: "message", text: t("T-533", { motivo: existing.reason ?? "—" }) };
    case "EXCUSED":
      return { kind: "message", text: `${t("T-3580")} · ${t("T-3581")}: ${excuseCell(existing)}` };
    default:
      return { kind: "message", text: t("T-095") };
  }
}

/**
 * El `r` de la dirección elige el texto de una asistencia que existe y que dice lo mismo (ADR-120
 * regla 6). La action redirige con él recién escrita la fila, pero cualquiera con sesión lo puede
 * escribir a mano: sin asistencia, o con una en otro estado, no pinta nada y decide la fila.
 */
function resultView(
  result: CheckInResultCode,
  existing: CheckInRow | null,
  points: number,
): CheckInView | null {
  const success = SUCCESS_VIEWS[result];
  if (success?.status === "APPROVED" && existing && !isCompleteAttendance(existing)) return null;
  return success && existing?.status === success.status ? success.view(points) : null;
}

/**
 * Los resultados que anuncian un registro, cada uno con el estado de la asistencia que lo respalda y
 * lo que pinta con ella. Es la única lista: sin esa fila no pintan nada ni cuentan para lo que sigue.
 */
const SUCCESS_VIEWS: Partial<
  Record<CheckInResultCode, { status: CheckInRow["status"]; view: (points: number) => CheckInView }>
> = {
  puntos: {
    status: "APPROVED",
    // El sello de marca ya dice "¡OE OE OE!": el texto no lo repite.
    view: (points) => ({
      kind: "message",
      text: t("T-092", { n: points }).replace(/\s*¡OE OE OE!$/, ""),
      success: true,
      points,
    }),
  },
  registrado: {
    status: "APPROVED",
    view: () => ({ kind: "message", text: t("T-093"), success: true }),
  },
  pendiente: {
    status: "PENDING",
    view: () => ({ kind: "message", text: t("T-094"), success: true }),
  },
};

/**
 * Lo que la pantalla le dice a quien no entra por su membresía (`NOT_ELIGIBLE`): un texto propio,
 * en segunda persona. T-673 es de la consola y va detrás de un nombre (ADR-123 regla 9).
 */
const notEligibleText = () => t("T-3269");

/** El texto de cada motivo por el que el registro propio no procede (ADR-120 regla 17). */
function denialText(denial: SelfCheckInEligibilityDenial, row: OccasionRow): string {
  switch (denial) {
    case "DRAFT":
      return t("T-526");
    case "CANCELLED":
      return t("T-524");
    case "CLOSED":
    case "WINDOW_CLOSED":
      return t("T-096");
    case "TERM_CLOSED":
      return t("T-525");
    case "NOT_OPEN_YET":
      return t("T-097", {
        fecha: formatDate(row.checkInOpensAt),
        hora: formatTime(row.checkInOpensAt),
      });
    case "NOT_ELIGIBLE":
      return notEligibleText();
    case "NEW_MEMBERS_ONLY":
      return t("T-523");
  }
}

/**
 * El motivo lo decide el dominio con el mismo orden que el comando; acá solo se elige su texto. Sin
 * motivo, la pantalla ofrece el registro: el código rotativo y el booster los responde el comando.
 */
function occasionView(
  row: OccasionRow,
  termClosed: boolean,
  membership: SelfCheckInFacts["membership"],
  now: Date,
  result: CheckInResultCode | null,
): CheckInView {
  const denial = selfCheckInEligibilityDenial({ occasion: row, termClosed, membership, now });
  if (denial) return { kind: "message", text: denialText(denial, row) };
  if (result === "inactivo") return { kind: "message", text: notEligibleText() };
  return {
    kind: "form",
    needsCode: row.requireRotatingCode,
    codeError: result === "codigo" ? t("T-099") : result === "falta-codigo" ? t("T-098") : null,
    boosterError: null,
  };
}

export async function resolveOccasion(publicId: string) {
  if (!isPublicId(publicId)) return null;
  const current = await getOccasionByPublicId(publicId);
  if (current) return current;
  const alias = await resolveAlias(`/a/${publicId}`);
  return alias ? getOccasion(alias.targetId) : null;
}

export async function checkInView(
  actor: Actor,
  row: OccasionRow,
  resultParam: string,
  appliedId: string,
  message: string,
) {
  const claimed = RESULT_CODES.find((code) => code === resultParam) ?? null;
  const [existing, membership, term] = await Promise.all([
    findCheckIn(row.id, actor.personId),
    getMembershipRef(actor.personId),
    getTerm(row.termId),
  ]);
  const now = new Date();
  const excuseState =
    existing?.attendanceExtent === "PARTIAL"
      ? (await listExcuseStates({ personId: actor.personId })).find(
          (item) => item.occasionId === row.id,
        )
      : undefined;
  const offerExcuse =
    existing?.attendanceExtent === "PARTIAL" &&
    canRequestExcuse(existing) &&
    excuseState?.status !== "PENDING";
  const fresh = claimed ? resultView(claimed, existing, row.points) : null;
  // Un resultado de éxito que la fila no respalda no cuenta para nada de lo que sigue.
  const result = claimed && SUCCESS_VIEWS[claimed] && !fresh ? null : claimed;
  const view: CheckInView =
    fresh ??
    (existing
      ? existingView(existing)
      : occasionView(
          row,
          term?.pointsClosedAt !== null && term?.pointsClosedAt !== undefined,
          membership,
          now,
          result,
        ));
  if (view.kind === "form" && result === "booster") {
    view.boosterError = message || (tList("T-2466")[3] ?? "");
  }

  // Selector de booster (ADR-067 regla 8): solo en ocasiones voluntarias con puntos y con la
  // gamificación activa; el `b` del redirect resuelve el nombre para el aviso de aplicado.
  const boosterEligible =
    isVoluntaryOccasion(row) && row.points > 0 && (await loadGamificationSettings()).enabled;
  const appliedBoosterId = result && result !== "booster" ? appliedId : "";
  const boosters: BoosterView[] =
    boosterEligible && (view.kind === "form" || appliedBoosterId)
      ? await listBoostersFor(actor.personId)
      : [];
  const selectable = boosters.filter((item) => item.state === "AVAILABLE");
  const targeted = selectable.find(
    (item) => item.target?.kind === "OCCASION" && item.target.id === row.id,
  );
  const applied = boosters.find(
    (item) =>
      item.id === appliedBoosterId && item.target?.kind === "OCCASION" && item.target.id === row.id,
  );
  const boosterNames = tLabels("T-2451", BOOSTER_KINDS);
  const boosterName = (kind: BoosterKind) => boosterNames[kind] ?? kind;
  const selectorLabels = tList("T-2578");

  return {
    existing,
    excuseState,
    offerExcuse,
    result,
    view,
    selectable,
    targeted,
    applied,
    boosterName,
    selectorLabels,
  };
}
