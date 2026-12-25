import { TableHead } from "@/app/admin/_kit/table";
import type { CommitteeRepresentationSummary } from "@/modules/participation";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** Cómo va cada comité con su representación en las asambleas y en qué escalón quedó. */
export function CommitteeRepresentation({ rows }: { rows: CommitteeRepresentationSummary[] }) {
  const ladderLabels = tList("T-2250");
  const [noDelegate, noAssemblies] = tList("T-2257");
  return (
    <section aria-labelledby="representacion" className="flex flex-col gap-3">
      <h2 id="representacion" className="text-display-md">
        {t("T-2253")}
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-tinta-suave">{noAssemblies}</p>
      ) : (
        <AdminTableRegion label={t("T-2253")}>
          <table className="admin-data-table text-left">
            <TableHead columns={tList("T-2249")} />
            <tbody>
              {rows.map((row) => (
                <tr key={row.committeeId} className="border-borde border-t">
                  <td className="font-semibold">
                    <Link
                      href={`/admin/comites/${row.committeeSlug}?area=personas`}
                      className="underline"
                    >
                      {row.committeeName}
                    </Link>
                  </td>
                  <td>{row.primary?.fullName ?? noDelegate}</td>
                  <td>{row.alternate?.fullName ?? noDelegate}</td>
                  <td>
                    {row.represented}/{row.assemblies}
                  </td>
                  <td>{row.unexcused}</td>
                  <td>
                    {row.excused}
                    {row.excusedOverflow ? (
                      <span className="block text-xs text-oe-orange">{t("T-2251")}</span>
                    ) : null}
                  </td>
                  <td>
                    <Insignia background={row.ladder === 0 ? "paper" : "naranja"}>
                      {ladderLabels[row.ladder]}
                    </Insignia>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableRegion>
      )}
    </section>
  );
}
