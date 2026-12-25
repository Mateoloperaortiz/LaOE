import { Insignia } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import {
  BOOSTER_KINDS,
  type BoosterKind,
  type CampaignPercent,
  CHALLENGE_KINDS,
  type ChallengeAudience,
  type ChallengeKind,
  type ChallengeState,
  type MemberChallengeStatus,
} from "../gamification-types";

// Tarjeta de un reto como la ve un miembro (ADR-067), en la lista de Mi OE y en la vista previa del
// editor del admin, que no trae los datos del miembro.

const AUDIENCES = [
  "ALL",
  "NEW",
  "VETERAN",
  "COMMITTEES",
] as const satisfies readonly ChallengeAudience[];
const STATES = [
  "DRAFT",
  "SCHEDULED",
  "OPEN",
  "CLOSED",
  "CANCELLED",
] as const satisfies readonly ChallengeState[];
const MEMBER_STATES = [
  "AVAILABLE",
  "SENT",
  "PENDING",
  "COMPLETED",
  "REJECTED",
  "EXPIRED",
] as const satisfies readonly MemberChallengeStatus[];
const STATUS_STYLE: Record<MemberChallengeStatus, "amarillo" | "naranja" | "sky" | "paper"> = {
  AVAILABLE: "paper",
  SENT: "sky",
  PENDING: "sky",
  COMPLETED: "amarillo",
  REJECTED: "naranja",
  EXPIRED: "naranja",
};

export interface ChallengeCardData {
  title: string;
  kind: ChallengeKind;
  audience: ChallengeAudience;
  closesAt: Date;
  basePoints: number;
  state: ChallengeState;
  /** Estado de la entrega del miembro; ausente en la vista previa del admin. */
  status?: MemberChallengeStatus;
  campaignPercent?: 0 | CampaignPercent;
  campaignEndsAt?: Date | null;
  /** Booster del miembro apuntado al reto. */
  boosterKind?: BoosterKind | null;
  /** Premio entregado (COMPLETED). */
  rewardPoints?: number | null;
  /** Premio reservado (PENDING). */
  pendingPoints?: number | null;
}

function Tags({ card }: { card: ChallengeCardData }) {
  return (
    <header className="flex flex-wrap items-center gap-2">
      <span className="eyebrow rounded-full border border-borde px-2 py-0.5 text-xs">
        {tLabels("T-2409", CHALLENGE_KINDS)[card.kind] ?? card.kind}
      </span>
      <span className="eyebrow text-xs text-tinta-suave">
        {tLabels("T-2411", AUDIENCES)[card.audience] ?? card.audience}
      </span>
      <span className="eyebrow text-xs text-tinta-suave">
        {tLabels("T-2511", STATES)[card.state] ?? card.state}
      </span>
      {card.status ? (
        <Insignia fondo={STATUS_STYLE[card.status]}>
          {tLabels("T-2410", MEMBER_STATES)[card.status] ?? card.status}
        </Insignia>
      ) : null}
    </header>
  );
}

export function ChallengeCard({ card }: { card: ChallengeCardData }) {
  const points =
    card.status === "COMPLETED" && card.rewardPoints != null ? card.rewardPoints : card.basePoints;
  return (
    <article className="flex flex-col gap-2 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4">
      <Tags card={card} />
      <h3 className="font-semibold text-titulo">{card.title}</h3>
      <p className="text-sm text-tinta-suave">
        {t("T-2412", { fecha: formatDateTime(card.closesAt) })}
      </p>
      <p className="font-semibold text-titulo">{t("T-2413", { n: points })}</p>
      {card.pendingPoints != null && card.status === "PENDING" ? (
        <p className="text-sm font-semibold">{t("T-2572", { n: card.pendingPoints })}</p>
      ) : null}
      {card.status && card.basePoints > 0 ? (
        <p className="text-sm text-tinta-suave">{t("T-2414")}</p>
      ) : null}
      {card.status && (card.campaignPercent ?? 0) > 0 ? (
        <p className="text-sm font-semibold text-titulo">
          {t("T-2416", {
            n: card.campaignPercent ?? 0,
            fecha: formatDateTime(card.campaignEndsAt ?? card.closesAt),
          })}
        </p>
      ) : null}
      {card.boosterKind ? (
        <p className="text-sm font-semibold">
          {t("T-2415", {
            booster: tLabels("T-2451", BOOSTER_KINDS)[card.boosterKind] ?? card.boosterKind,
          })}
        </p>
      ) : null}
    </article>
  );
}
