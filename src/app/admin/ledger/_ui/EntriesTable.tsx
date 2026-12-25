import { type listLedger, POINT_ENTRY_KINDS, type PointEntryKind } from "@/modules/participation";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import type { HrefFor, Term } from "./Filters";

export type Entry = Awaited<ReturnType<typeof listLedger>>["rows"][number];

/** Se revierte lo que se registró a mano y sigue en pie. */
function ReverseCell({ entry, hrefFor }: { entry: Entry; hrefFor: HrefFor }) {
  if (entry.reversedById) {
    return <span className="text-xs text-tinta-suave">{tList("T-085")[2]}</span>;
  }
  if (entry.kind !== "ADJUSTMENT" && entry.kind !== "LEGACY") return null;
  return (
    <Link
      href={hrefFor({ accion: "revertir", entrada: entry.id })}
      className="boton-secundario min-h-8 px-3 py-1 text-xs"
    >
      {t("T-630")}
    </Link>
  );
}

export function EntriesTable({
  entries,
  terms,
  nameOf,
  hrefFor,
}: {
  entries: Entry[];
  terms: Term[];
  nameOf: (personId: string) => string;
  hrefFor: HrefFor;
}) {
  if (entries.length === 0) return <p className="text-tinta-suave">{t("T-256")}</p>;
  const termCode = new Map(terms.map((item) => [item.id, item.code]));
  const kindLabels = tLabels("T-085", POINT_ENTRY_KINDS);
  const columns = tList("T-623");
  return (
    <div className="overflow-x-auto">
      <table className="admin-data-table w-full text-sm">
        <thead>
          <tr className="text-left">
            {columns.map((label) => (
              <th scope="col" key={label} className="eyebrow py-2 pr-4 text-xs">
                {label}
              </th>
            ))}
            <th scope="col" className="py-2" />
          </tr>
        </thead>
        <tbody>
          {entries.map((row) => (
            <tr key={row.id} className="border-borde border-t">
              <td data-label={columns[0]} className="py-2 pr-4 whitespace-nowrap">
                {formatDateTime(row.createdAt)}
              </td>
              <td data-label={columns[1]} className="py-2 pr-4 font-semibold">
                <Link href={`/admin/personas/${row.personId}?pestana=participacion`}>
                  {nameOf(row.personId)}
                </Link>
              </td>
              <td data-label={columns[2]} className="py-2 pr-4">
                {termCode.get(row.termId) ?? ""}
              </td>
              <td data-label={columns[3]} className="py-2 pr-4">
                {kindLabels[row.kind as PointEntryKind] ?? row.kind}
              </td>
              <td
                data-label={columns[4]}
                className={`py-2 pr-4 tabular-nums ${row.points < 0 ? "text-oe-orange" : ""}`}
              >
                {row.points > 0 ? `+${row.points}` : row.points}
              </td>
              <td data-label={columns[5]} className="py-2 pr-4">
                {row.reason}
              </td>
              <td data-label={columns[6]} className="py-2 pr-4">
                {row.createdById ? nameOf(row.createdById) : t("T-515")}
              </td>
              <td data-label={t("T-1500")} className="py-2">
                <ReverseCell entry={row} hrefFor={hrefFor} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
