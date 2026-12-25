import { createId } from "@paralleldrive/cuid2";
import type { MemberLoan } from "@/app/_reads/member-inventory";
import { LoanDetails } from "@/app/_ui/LoanDetails";
import { t, tList } from "@/shared/copy";
import { utcToBogotaInput } from "@/shared/lib/dates";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { reserveAction } from "../actions";

/** Un préstamo pedido y, si está avalado y le queda material, el formulario para reservarlo. */
export function LoanCard({ loan: { row, source, pending } }: { loan: MemberLoan }) {
  return (
    <article
      id={row.id}
      className="grid min-w-0 grid-cols-1 gap-3 rounded-tarjeta bg-superficie p-4 wrap-anywhere"
    >
      <LoanDetails row={row} />
      {source && pending.length > 0 && (
        <form action={reserveAction} className="grid min-w-0 grid-cols-1 gap-3">
          <HiddenFields
            values={{
              requestKey: createId(),
              approvalId: row.id,
              source: source.value,
              startsAt: utcToBogotaInput(row.startsAt),
              endsAt: utcToBogotaInput(row.endsAt),
            }}
          />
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
              {source.delegates.map((delegate) => (
                <option key={delegate.id} value={delegate.id}>
                  {delegate.name}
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
