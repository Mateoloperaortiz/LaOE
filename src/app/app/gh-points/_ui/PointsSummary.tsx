import type { levelFor } from "@/modules/participation";
import type { TermRow } from "@/modules/terms";
import { Cartel, SelloOE } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { pointLevelLabel } from "../point-labels";

/** El afiche del saldo: nivel, cuánto falta para el siguiente y el puesto propio. */
export function PointsSummary({
  term,
  total,
  level,
  position,
}: {
  term: TermRow;
  total: number;
  level: ReturnType<typeof levelFor>;
  position: { rank: number | null; of: number } | null;
}) {
  const current = t("T-535", { nivel: pointLevelLabel(level.index) });
  const levelText =
    level.remaining === null
      ? current
      : `${current} · ${t("T-536", { n: level.remaining, nivel: pointLevelLabel(level.index + 1) })}`;
  return (
    <Cartel
      className="member-points-summary"
      variante="amarillo"
      nivel="h2"
      tamano="hero"
      eyebrow={term.code}
      titulo={t("T-081", { n: total })}
      subtitulo={
        term.pointsClosedAt ? t("T-549", { fecha: formatDate(term.pointsClosedAt) }) : levelText
      }
      elemento={null}
    >
      {level.next === null ? (
        <div className="mt-6 flex flex-col items-start gap-2">
          <p className="font-semibold">{t("T-537").replace(/\s*¡OE OE OE!$/, "")}</p>
          <SelloOE tamano="md" />
        </div>
      ) : null}
      <p className="mt-6 text-sm" data-puesto={position?.rank ?? ""}>
        {position?.rank
          ? `${t("T-559")}: ${t("T-540", { puesto: position.rank, total: position.of })}`
          : t("T-541")}
      </p>
    </Cartel>
  );
}
