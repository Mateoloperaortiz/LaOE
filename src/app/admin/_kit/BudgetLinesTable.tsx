import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { tList } from "@/shared/copy";
import { formatExactMoney } from "@/shared/lib/money";
import { TableHead } from "./table";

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
    <AdminTableRegion label={label}>
      <table className="admin-data-table text-left">
        <TableHead columns={tList("T-2191")} />
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="border-t border-borde">
              <td>{line.name}</td>
              <td>{formatExactMoney(line.assigned)}</td>
              <td>{formatExactMoney(line.spent)}</td>
              <td>{formatExactMoney(line.transferredIn - line.transferredOut)}</td>
              <td>{formatExactMoney(line.committed)}</td>
              <td className="font-semibold">{formatExactMoney(line.available)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </AdminTableRegion>
  );
}
