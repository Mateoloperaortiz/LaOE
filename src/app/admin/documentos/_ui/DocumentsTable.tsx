import { DOCUMENT_KINDS, type DocumentListRow } from "@/modules/content";
import { statusCell } from "@/shared/admin-kit/publication";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function DocumentsTable({ rows, empty }: { rows: DocumentListRow[]; empty: string }) {
  const columns = tList("T-500");
  const kinds = tLabels("T-394", DOCUMENT_KINDS);
  return (
    <div className="admin-table-wrap overflow-x-auto rounded-xl border border-borde">
      <table className="admin-data-table w-full text-left text-sm">
        <caption className="sr-only">{tList("T-425")[0]}</caption>
        <thead className="eyebrow bg-fondo-suave text-xs">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="px-4 py-3">
                {column}
              </th>
            ))}
            <th scope="col" className="px-4 py-3">
              {t("T-1426")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr className="border-t border-borde">
              <td colSpan={columns.length + 1} className="px-4 py-10 text-tinta-suave">
                {empty}
              </td>
            </tr>
          ) : null}
          {rows.map((row) => {
            const status = statusCell(row.status);
            return (
              <tr key={row.id} className="border-t border-borde align-top">
                <td data-label={columns[0]} className="px-4 py-3 font-semibold">
                  <Link href={`/admin/documentos/${row.id}`}>{row.title}</Link>
                </td>
                <td data-label={columns[1]} className="px-4 py-3">
                  {kinds[row.kind] ?? row.kind}
                </td>
                <td data-label={columns[2]} className="px-4 py-3">
                  {row.version}
                </td>
                <td data-label={columns[3]} className="px-4 py-3">
                  <p>{row.articleCount}</p>
                  {row.unitCount > row.articleCount ? (
                    <p className="mt-1 text-xs text-tinta-suave">
                      {t("T-1285", { n: row.unitCount - row.articleCount })}
                    </p>
                  ) : null}
                </td>
                <td data-label={columns[4]} className="px-4 py-3">
                  <Insignia background={status.badge}>{status.text}</Insignia>
                </td>
                <td data-label={columns[5]} className="px-4 py-3">
                  {formatDateTime(row.createdAt)}
                </td>
                <td data-label={t("T-1426")} className="px-4 py-3">
                  <Link href={`/admin/documentos/${row.id}`} className="font-semibold underline">
                    {t("T-1282")}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
