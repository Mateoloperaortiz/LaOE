import { CHECK_IN_RESULTS, type CheckInResultCode } from "@/app/_lib/submit-check-in";
import { listExcuseStates } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  ATTENDANCE_LISTS,
  type BoosterView,
  type CheckInRow,
  canRequestExcuse,
  findCheckIn,
  getOccasion,
  getOccasionByPublicId,
  isCompleteAttendance,
  isVoluntaryOccasion,
  listBoostersFor,
  loadGamificationSettings,
  type OccasionRow,
  type SelfCheckInEligibilityDenial,
  type SelfCheckInFacts,
  selfCheckInEligibilityDenial,
} from "@/modules/participation";
import { excuseCell, occasionPointsText } from "@/modules/participation/admin";
import { getMembershipRef } from "@/modules/people";
import { resolveAlias } from "@/modules/system";
import { getTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatTime } from "@/shared/lib/dates";
import { isPublicId } from "@/shared/lib/occasion-public-id";

type CheckInView =
  | { kind: "message"; text: string; success?: boolean; points?: number }
  | {
      kind: "form";
      needsCode: boolean;
      codeError: string | null;
      boosterError: string | null;
    };

export type CheckIn = Awaited<ReturnType<typeof checkInView>>;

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
 * El `r` de la dirección elige el texto de una asistencia que existe y dice lo mismo (ADR-120): como
 * cualquiera lo puede escribir a mano, sin una fila que lo respalde no pinta nada.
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

/** Los resultados que anuncian un registro, con el estado de la asistencia que respalda a cada uno. */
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
 * en segunda persona. T-673 es de la consola y va detrás de un nombre (ADR-123).
 */
const notEligibleText = () => t("T-3269");

function denialText(denial: SelfCheckInEligibilityDenial, occasion: OccasionRow): string {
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
        fecha: formatDate(occasion.checkInOpensAt),
        hora: formatTime(occasion.checkInOpensAt),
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
  occasion: OccasionRow,
  termClosed: boolean,
  membership: SelfCheckInFacts["membership"],
  now: Date,
  result: CheckInResultCode | null,
): CheckInView {
  const denial = selfCheckInEligibilityDenial({ occasion: occasion, termClosed, membership, now });
  if (denial) return { kind: "message", text: denialText(denial, occasion) };
  if (result === "inactivo") return { kind: "message", text: notEligibleText() };
  return {
    kind: "form",
    needsCode: occasion.requireRotatingCode,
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

/**
 * El selector de booster (ADR-067): solo en ocasiones voluntarias con puntos y con la gamificación
 * activa. `appliedId` es el que acaba de aplicarse, para nombrarlo en el aviso.
 */
async function boosterChoices(
  actor: Actor,
  occasion: OccasionRow,
  offersForm: boolean,
  appliedId: string,
) {
  const eligible =
    isVoluntaryOccasion(occasion) &&
    occasion.points > 0 &&
    (await loadGamificationSettings()).enabled;
  const boosters =
    eligible && (offersForm || appliedId) ? await listBoostersFor(actor.personId) : [];
  const targetsOccasion = ({ target }: BoosterView) =>
    target?.kind === "OCCASION" && target.id === occasion.id;
  const selectable = boosters.filter((item) => item.state === "AVAILABLE");
  return {
    selectable,
    targeted: selectable.find(targetsOccasion),
    applied: boosters.find((item) => item.id === appliedId && targetsOccasion(item)),
  };
}

export async function checkInView(
  actor: Actor,
  occasion: OccasionRow,
  resultParam: string,
  appliedId: string,
  message: string,
) {
  const claimed = CHECK_IN_RESULTS.find((code) => code === resultParam) ?? null;
  const [existing, membership, term] = await Promise.all([
    findCheckIn(occasion.id, actor.personId),
    getMembershipRef(actor.personId),
    getTerm(occasion.termId),
  ]);
  const now = new Date();
  const partial = existing?.attendanceExtent === "PARTIAL";
  const excuseState = partial
    ? (await listExcuseStates({ personId: actor.personId })).find(
        (item) => item.occasionId === occasion.id,
      )
    : undefined;
  const offerExcuse = partial && canRequestExcuse(existing) && excuseState?.status !== "PENDING";
  const fresh = claimed ? resultView(claimed, existing, occasion.points) : null;
  // Un resultado de éxito que la fila no respalda no cuenta para nada de lo que sigue.
  const result = claimed && SUCCESS_VIEWS[claimed] && !fresh ? null : claimed;
  const view =
    fresh ??
    (existing
      ? existingView(existing)
      : occasionView(occasion, Boolean(term?.pointsClosedAt), membership, now, result));
  if (view.kind === "form" && result === "booster") {
    view.boosterError = message || tList("T-2466")[3];
  }
  const boosters = await boosterChoices(
    actor,
    occasion,
    view.kind === "form",
    result && result !== "booster" ? appliedId : "",
  );
  return {
    existing,
    excuseState,
    excuseLink: offerExcuse
      ? {
          href: `/app/solicitudes?tipo=excusa&ocasion=${encodeURIComponent(occasion.id)}`,
          label: t("T-3584"),
        }
      : { href: "/app/solicitudes#solicitudes", label: t("T-3589") },
    result,
    view,
    ...boosters,
    pointsText:
      partial || existing?.status === "EXCUSED" ? t("T-3598") : occasionPointsText(occasion),
  };
}
