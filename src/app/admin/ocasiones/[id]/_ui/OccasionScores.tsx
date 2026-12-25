import type { listOccasionScores } from "@/modules/participation";
import { t, tList } from "@/shared/copy";
import { PlainTable } from "../../../_kit/PlainTable";

/** La participación de cada comité en una ocasión con puntos. */
export function OccasionScores({
  scores,
  committeeName,
}: {
  scores: Awaited<ReturnType<typeof listOccasionScores>>;
  committeeName: ReadonlyMap<string, string>;
}) {
  return (
    <section aria-label={t("T-604")} className="flex flex-col gap-3">
      <h2 className="text-display-md">{t("T-604")}</h2>
      {scores.length === 0 ? (
        <p className="text-tinta-suave">{t("T-606")}</p>
      ) : (
        <PlainTable label={t("T-604")} columns={tList("T-605")}>
          {scores.map((row) => (
            <tr key={row.id} className="border-borde border-t">
              <td className="py-2 pr-4 font-semibold">
                {committeeName.get(row.committeeId) ?? ""}
              </td>
              <td className="py-2 pr-4">{row.present}</td>
              <td className="py-2 pr-4">{row.eligible}</td>
              <td className="py-2 pr-4">{Math.round(row.rate * 100)} %</td>
              <td className="py-2 pr-4">{Math.round(row.smoothedRate * 100)} %</td>
            </tr>
          ))}
        </PlainTable>
      )}
    </section>
  );
}
