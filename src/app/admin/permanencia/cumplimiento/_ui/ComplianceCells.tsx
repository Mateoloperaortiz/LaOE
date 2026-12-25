import { withQuery } from "@/app/_lib/search";
import { complianceTone, conditionLabel } from "@/app/admin/permanencia/_ui/compliance";
import { statusLabel } from "@/modules/people/admin";
import { COMPLIANCE_STATES, type listCompliance } from "@/modules/permanence";
import { Insignia } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

type ComplianceRow = Awaited<ReturnType<typeof listCompliance>>[number];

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
  const stateLabels: Readonly<Record<string, string>> = tLabels("T-791", COMPLIANCE_STATES);
  return (
    <>
      <td className="py-2 pr-3">
        {row.condition
          ? conditionLabel(row.condition)
          : t("T-793", { estado: statusLabel(row.status) })}
      </td>
      <td className="py-2 pr-3">{row.committeeName}</td>
      <td className="py-2 pr-3 tabular-nums">{row.generalTotal}</td>
      <td className="py-2 pr-3 tabular-nums">{row.committeeTotal}</td>
      <td className="py-2 pr-3 font-semibold tabular-nums">{row.total}</td>
      <td className="py-2 pr-3 tabular-nums">{row.threshold || ""}</td>
      <td className="py-2 pr-3">
        {row.state ? (
          <Insignia fondo={complianceTone(row.state)}>
            {stateLabels[row.state] ?? row.state}
          </Insignia>
        ) : null}
      </td>
    </>
  );
}
