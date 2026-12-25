import type { listCommitteeRepresentation } from "@/modules/participation";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** Cómo va cada comité con su representación en las asambleas y en qué escalón quedó. */
export function CommitteeRepresentation({
  rows,
}: {
  rows: Awaited<ReturnType<typeof listCommitteeRepresentation>>;
}) {
  const ladderLabels = tList("T-2250");
  const [sinRepresentante, sinAsambleas] = tList("T-2257");
  return (
    <section aria-labelledby="representacion" className="flex flex-col gap-3">
      <h2 id="representacion" className="text-display-md">
        {t("T-2253")}
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-tinta-suave">{sinAsambleas}</p>
      ) : (
        <AdminTableRegion
          label={t("T-2253")}
          className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde"
        >
          <table className="admin-data-table w-full text-left text-sm">
            <thead className="eyebrow bg-fondo-suave text-xs">
              <tr>
                {tList("T-2249").map((column) => (
                  <th key={column} scope="col" className="px-3 py-2">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.committeeId} className="border-borde border-t">
                  <td className="px-3 py-2 font-semibold">
                    <Link
                      href={`/admin/comites/${row.committeeSlug}?area=personas`}
                      className="underline"
                    >
                      {row.committeeName}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{row.titular?.fullName ?? sinRepresentante}</td>
                  <td className="px-3 py-2">{row.suplente?.fullName ?? sinRepresentante}</td>
                  <td className="px-3 py-2">
                    {row.represented}/{row.assemblies}
                  </td>
                  <td className="px-3 py-2">{row.unexcused}</td>
                  <td className="px-3 py-2">
                    {row.excused}
                    {row.excusedOverflow ? (
                      <span className="block text-xs text-oe-orange">{t("T-2251")}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <Insignia fondo={row.ladder === 0 ? "paper" : "naranja"}>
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
