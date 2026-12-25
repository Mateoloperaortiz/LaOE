import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { tList } from "@/shared/copy";
import { formatExactMoney } from "@/shared/lib/money";

type Line = {
  id: string;
  name: string;
  assigned: number;
  spent: number;
  transferredIn: number;
  transferredOut: number;
  committed: number;
  available: number;
};

/** Los rubros de un presupuesto con lo asignado, lo gastado y lo que queda. */
export function BudgetLinesTable({ label, lines }: { label: string; lines: readonly Line[] }) {
  return (
    <AdminTableRegion
      label={label}
      className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde"
    >
      <table className="admin-data-table w-full text-left text-sm">
        <thead className="eyebrow bg-fondo-suave text-xs">
          <tr>
            {tList("T-2191").map((column) => (
              <th scope="col" key={column} className="px-3 py-2">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="border-t border-borde">
              <td className="px-3 py-2">{line.name}</td>
              <td className="px-3 py-2">{formatExactMoney(line.assigned)}</td>
              <td className="px-3 py-2">{formatExactMoney(line.spent)}</td>
              <td className="px-3 py-2">
                {formatExactMoney(line.transferredIn - line.transferredOut)}
              </td>
              <td className="px-3 py-2">{formatExactMoney(line.committed)}</td>
              <td className="px-3 py-2 font-semibold">{formatExactMoney(line.available)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </AdminTableRegion>
  );
}
