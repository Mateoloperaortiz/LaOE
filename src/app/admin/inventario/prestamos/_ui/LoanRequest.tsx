import { LoanDetails } from "@/app/app/inventario/_ui/LoanDetails";
import type { listLoanApprovals } from "@/modules/inventory";
import { tList } from "@/shared/copy";
import { decideLoanAction } from "../../actions";

export function LoanRequest({
  row,
}: {
  row: Awaited<ReturnType<typeof listLoanApprovals>>[number];
}) {
  const [approve, reject] = tList("T-5086");
  return (
    <article id={row.id} className="grid gap-3 rounded-tarjeta border border-borde p-4">
      <LoanDetails row={row} />
      {row.status === "PENDING" && (
        <form action={decideLoanAction} className="grid gap-2">
          <input type="hidden" name="id" value={row.id} />
          <label>
            {tList("T-5154")[6]}
            <textarea className="campo w-full" name="note" maxLength={500} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="boton-primario" name="decision" value="APPROVED">
              {approve}
            </button>
            <button type="submit" className="boton-secundario" name="decision" value="REJECTED">
              {reject}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
