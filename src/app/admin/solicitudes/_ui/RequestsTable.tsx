import type { listRequests } from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

type Row = Awaited<ReturnType<typeof listRequests>>["rows"][number];

const TONE = {
  PENDING: "sky",
  APPROVED: "amarillo",
  REJECTED: "naranja",
  WITHDRAWN: "paper",
} as const satisfies Record<Row["status"], string>;

export function RequestsTable({
  rows,
  hrefFor,
}: {
  rows: readonly Row[];
  /** La bandeja con esa solicitud abierta. */
  hrefFor: (requestId: string) => string;
}) {
  const columns = tList("T-998");
  return (
    <div className="overflow-x-auto">
      <table className="admin-data-table w-full min-w-[48rem] text-left text-sm">
        <thead>
          <tr className="border-b border-borde">
            {columns.map((column) => (
              <th scope="col" key={column} className="eyebrow py-2 pr-4 text-xs">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-borde">
              <td data-label={columns[0]} className="py-2 pr-4 font-semibold">
                <Link href={hrefFor(row.id)} className="underline">
                  {row.personName}
                </Link>
              </td>
              <td data-label={columns[1]} className="py-2 pr-4">
                {row.kindLabel}
              </td>
              <td data-label={columns[2]} className="py-2 pr-4">
                {row.detail}
              </td>
              <td data-label={columns[3]} className="py-2 pr-4">
                {formatDateTime(row.createdAt)}
              </td>
              <td data-label={columns[4]} className="py-2 pr-4">
                <Insignia fondo={TONE[row.status]}>{row.statusLabel}</Insignia>
              </td>
              <td data-label={columns[5]} className="py-2 pr-4">
                {row.decidedByName ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
