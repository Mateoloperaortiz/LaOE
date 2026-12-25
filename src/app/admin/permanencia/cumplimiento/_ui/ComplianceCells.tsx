import { withQuery } from "@/app/_lib/search";
import { complianceTone } from "@/app/admin/_kit/compliance-tone";
import { membershipStatusLabel } from "@/modules/people";
import { type ComplianceRow, complianceLabel, conditionLabel } from "@/modules/permanence";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** Dar un bono a la persona de la fila, si se la evalúa. */
export function BonusLink({ row, bonusHref }: { row: ComplianceRow; bonusHref: string }) {
  if (row.status !== "ACTIVE" || !row.state) return null;
  return (
    <Link
      href={withQuery(bonusHref, { persona: row.personId })}
      prefetch={false}
      scroll={false}
      className="text-xs font-medium underline"
      aria-label={t("T-4880", { nombre: row.personName })}
    >
      {t("T-4881")}
    </Link>
  );
}

/** De la condición al estado: cómo va la persona en el comité de la fila. */
export function ComplianceCells({ row }: { row: ComplianceRow }) {
  return (
    <>
      <td>
        {row.condition
          ? conditionLabel(row.condition)
          : t("T-793", { estado: membershipStatusLabel(row.status) })}
      </td>
      <td>{row.committeeName}</td>
      <td className="tabular-nums">{row.generalTotal}</td>
      <td className="tabular-nums">{row.committeeTotal}</td>
      <td className="font-semibold tabular-nums">{row.total}</td>
      <td className="tabular-nums">{row.threshold || ""}</td>
      <td>
        {row.state ? (
          <Insignia background={complianceTone(row.state)}>{complianceLabel(row.state)}</Insignia>
        ) : null}
      </td>
    </>
  );
}
