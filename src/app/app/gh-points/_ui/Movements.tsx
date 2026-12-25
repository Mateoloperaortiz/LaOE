import { type listEntriesFor, POINT_ENTRY_KINDS } from "@/modules/participation";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { Vacio } from "../../_ui/Vacio";

export function Movements({ entries }: { entries: Awaited<ReturnType<typeof listEntriesFor>> }) {
  const kindLabels = tLabels("T-085", POINT_ENTRY_KINDS);
  const [date, movement, points] = tList("T-552");
  return (
    <section aria-labelledby="movimientos" className="flex flex-col gap-4">
      <h2 id="movimientos" className="text-display-md">
        {t("T-538")}
      </h2>
      {entries.length === 0 ? (
        <Vacio texto={t("T-086")} elemento="estrella" color="text-oe-yellow" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th className="eyebrow py-2 pr-4 text-xs">{date}</th>
                <th className="eyebrow py-2 pr-4 text-xs">{movement}</th>
                <th className="eyebrow py-2 text-right text-xs">{points}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-borde border-t">
                  <td className="py-2 pr-4 whitespace-nowrap">{formatDateTime(entry.createdAt)}</td>
                  <td className="py-2 pr-4">
                    <span className="font-semibold">{kindLabels[entry.kind] ?? entry.kind}</span>
                    <span className="text-tinta-suave"> · {entry.reason}</span>
                  </td>
                  <td className="py-2 text-right font-semibold tabular-nums">
                    {entry.points < 0 ? (
                      <Insignia fondo="naranja">{entry.points}</Insignia>
                    ) : (
                      `+${entry.points}`
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
