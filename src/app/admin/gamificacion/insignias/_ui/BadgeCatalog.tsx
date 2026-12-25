import { BADGE_FAMILIES, type listBadgeCatalogAdmin } from "@/modules/participation";
import { t, tLabels, tList } from "@/shared/copy";
import { CheckIcon } from "@/shared/ui/icons/CheckIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { ScrollRegion } from "../../_ui/ScrollRegion";

export function BadgeCatalog({
  catalog,
}: {
  catalog: Awaited<ReturnType<typeof listBadgeCatalogAdmin>>;
}) {
  const familyNames = tLabels("T-2473", BADGE_FAMILIES);
  const [yes, no] = tList("T-2670");
  return (
    <section className="flex flex-col gap-4" aria-labelledby="catalogo-titulo">
      <h2 id="catalogo-titulo" className="text-display-md">
        {t("T-2540")}
      </h2>
      <ScrollRegion>
        <table className="w-full min-w-[48rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-borde text-left">
              {tList("T-2541").map((column) => (
                <th key={column} className="py-2 pr-4">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {catalog.map((badge) => (
              <tr key={badge.id} className="border-b border-borde align-top">
                <td className="py-2 pr-4 font-mono text-xs">{badge.code}</td>
                <td className="py-2 pr-4">{familyNames[badge.family] ?? badge.family}</td>
                <td className="py-2 pr-4">{badge.level}</td>
                <td className="py-2 pr-4">{badge.threshold ?? "—"}</td>
                <td className="py-2 pr-4 font-semibold">{badge.name}</td>
                <td className="py-2 pr-4">
                  {badge.active ? <CheckIcon label={yes} /> : <XIcon label={no} />}
                </td>
                <td className="py-2">{badge.unlocks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}
