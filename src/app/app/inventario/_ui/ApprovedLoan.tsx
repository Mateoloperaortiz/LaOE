import { createId } from "@paralleldrive/cuid2";
import { t, tList } from "@/shared/copy";
import { utcToBogotaInput } from "@/shared/lib/dates";
import { reserveAction } from "../actions";
import type { MemberLoan } from "../member-inventory";
import { LoanDetails } from "./LoanDetails";

/** Un préstamo pedido y, si está avalado y le queda material, el formulario para reservarlo. */
export function ApprovedLoan({ loan: { row, source, pending } }: { loan: MemberLoan }) {
  return (
    <article
      id={row.id}
      className="grid min-w-0 grid-cols-1 gap-3 rounded-tarjeta bg-superficie p-4 wrap-anywhere"
    >
      <LoanDetails row={row} />
      {source && pending.length > 0 && (
        <form action={reserveAction} className="grid min-w-0 grid-cols-1 gap-3">
          <input type="hidden" name="requestKey" value={createId()} />
          <input type="hidden" name="approvalId" value={row.id} />
          <input type="hidden" name="source" value={source.value} />
          <input type="hidden" name="startsAt" value={utcToBogotaInput(row.startsAt)} />
          <input type="hidden" name="endsAt" value={utcToBogotaInput(row.endsAt)} />
          {pending.map((line) => (
            <label key={line.itemId} className="grid min-w-0 gap-1">
              {tList("T-5193")[6]} · {line.name}
              <input type="hidden" name="itemId" value={line.itemId} />
              <input
                className="campo w-full min-w-0"
                name={`quantity-${line.itemId}`}
                type="number"
                min={0}
                max={line.remaining}
                defaultValue={line.remaining}
              />
            </label>
          ))}
          <label className="grid min-w-0 gap-1">
            {t("T-4316")}
            <select name="collectorId" className="campo w-full min-w-0 truncate">
              <option value="">{t("T-4317")}</option>
              {source.delegates.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="boton-primario">
            {tList("T-5189")[16]}
          </button>
        </form>
      )}
    </article>
  );
}
