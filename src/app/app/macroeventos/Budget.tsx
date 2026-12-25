import { createId } from "@paralleldrive/cuid2";
import type { editionBudgetsFor } from "@/modules/finance";
import { boardApprovalLabel } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { bogotaHourToUtc, formatDate, todayKey } from "@/shared/lib/dates";
import { formatExactMoney } from "@/shared/lib/money";
import { editionFinanceAction } from "./actions";

type Budget = Awaited<ReturnType<typeof editionBudgetsFor>>[number];
const fmt = (day: string) => formatDate(bogotaHourToUtc(day, 12));

function Decision({ id, kind }: { id: string; kind: "budget" | "purchase" }) {
  const [approve, reject, reason] = tList("T-6048");
  return (
    <form action={editionFinanceAction} className="grid gap-2">
      <input type="hidden" name="operation" value="review" />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1">
        {reason}
        <input name="note" className="campo w-full" maxLength={500} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="boton-primario" name="decision" value="APPROVED" type="submit">
          {approve}
        </button>
        <button className="boton-secundario" name="decision" value="REJECTED" type="submit">
          {reject}
        </button>
      </div>
    </form>
  );
}

type Purchase = Budget["purchases"][number];

function BudgetLine({ line }: { line: Budget["lines"][number] }) {
  const [assigned, held, spent, available] = tList("T-6044");
  return (
    <section className="grid gap-2 rounded-control bg-relleno p-3">
      <h3 className="font-semibold">{line.name}</h3>
      <dl className="grid grid-cols-2 gap-3 tabular-nums md:grid-cols-4">
        {[
          [assigned, line.assigned],
          [held, line.committed],
          [spent, line.paid],
          [available, line.available],
        ].map(([label, amount]) => (
          <div key={label}>
            <dt className="text-secundario text-tinta-secundaria">{label}</dt>
            <dd className="text-titulo font-semibold">{formatExactMoney(Number(amount) / 100)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function AuthorizationForm({ budgetId }: { budgetId: string }) {
  const [, date, record] = tList("T-6047");
  return (
    <form action={editionFinanceAction} className="grid gap-2">
      <input type="hidden" name="operation" value="authorize" />
      <input type="hidden" name="id" value={budgetId} />
      <label className="grid gap-1">
        {date}
        <input type="date" name="day" className="campo w-full" required max={todayKey()} />
      </label>
      <button type="submit" className="boton-secundario justify-self-start">
        {record}
      </button>
    </form>
  );
}

function PaymentForm({ item, editionId }: { item: Purchase; editionId: string }) {
  const [day, pay] = tList("T-6046");
  return (
    <form action={editionFinanceAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="operation" value="pay" />
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="edition" value={editionId} />
      <label className="grid min-w-0 gap-1">
        {day}
        <input
          className="campo w-full"
          type="date"
          required
          name="day"
          min={item.decidedAt ? todayKey(item.decidedAt) : undefined}
          max={todayKey()}
        />
      </label>
      <button type="submit" className="boton-primario">
        {pay}
      </button>
    </form>
  );
}

function PurchaseOrder({
  item,
  editionId,
  owner,
  decides,
}: {
  item: Purchase;
  editionId: string;
  owner: boolean;
  decides: boolean;
}) {
  return (
    <section id={item.id} className="grid gap-2 border-t border-linea-tenue pt-4">
      <h4 className="font-semibold">
        {item.title} · {formatExactMoney(Number(item.amount))}
      </h4>
      <p>
        {item.line} · {item.prerequest}
      </p>
      <strong>
        {item.paidOn
          ? `${tList("T-6046")[2]} · ${fmt(item.paidOn)}`
          : boardApprovalLabel(item.status)}
      </strong>
      {item.note && <p>{item.note}</p>}
      {decides && item.status === "PENDING" && <Decision id={item.id} kind="purchase" />}
      {owner && item.status === "APPROVED" && !item.paidOn && (
        <PaymentForm item={item} editionId={editionId} />
      )}
    </section>
  );
}

function PurchaseForm({ row }: { row: Budget }) {
  const [order, concept, price, reference, submit] = tList("T-6045");
  return (
    <details>
      <summary className="cursor-pointer py-3 font-semibold text-enlace">{order}</summary>
      <form action={editionFinanceAction} className="grid gap-3">
        <input type="hidden" name="operation" value="buy" />
        <input type="hidden" name="edition" value={row.editionId} />
        <input type="hidden" name="budget" value={row.id} />
        <input type="hidden" name="id" value={createId()} />
        <label className="grid gap-1">
          {tList("T-6043")[1]}
          <select name="line" className="campo w-full" required>
            {row.lines.map((l) => (
              <option key={l.name} value={l.name} disabled={!l.available}>
                {l.name} · {formatExactMoney(l.available / 100)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          {concept}
          <input name="title" className="campo w-full" required minLength={2} maxLength={160} />
        </label>
        <label className="grid gap-1">
          {price}
          <input name="amount" inputMode="decimal" className="campo w-full" required />
        </label>
        <label className="grid gap-1">
          {reference}
          <input
            name="prerequest"
            className="campo w-full"
            required
            minLength={2}
            maxLength={140}
          />
        </label>
        <button type="submit" className="boton-primario justify-self-start">
          {submit}
        </button>
      </form>
    </details>
  );
}

export function BudgetPanel({
  row,
  owner = false,
  admin = false,
  decides = false,
}: {
  row: Budget;
  owner?: boolean;
  admin?: boolean;
  decides?: boolean;
}) {
  const [authorize, , , missing, open] = tList("T-6047");
  const [, , , , , orders, empty] = tList("T-6045");
  const active = row.authorizedOn !== null && row.status === "APPROVED";
  return (
    <article
      id={`b-${row.id}`}
      className="grid min-w-0 gap-4 rounded-tarjeta bg-superficie p-4 wrap-anywhere sombra-flota md:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="titulo-seccion">{row.name}</h2>
        <strong>{active ? open : boardApprovalLabel(row.status)}</strong>
      </header>
      {row.note && <p>{row.note}</p>}
      {row.lines.map((line) => (
        <BudgetLine key={line.name} line={line} />
      ))}
      {decides && row.status === "PENDING" && <Decision id={row.id} kind="budget" />}
      {row.authorizedOn ? (
        <p>
          {authorize} · {fmt(row.authorizedOn)}
        </p>
      ) : (
        row.status !== "REJECTED" && <p>{missing}</p>
      )}
      {admin && !row.authorizedOn && row.status !== "REJECTED" && (
        <AuthorizationForm budgetId={row.id} />
      )}
      {active && (
        <>
          <h3 className="font-semibold">{orders}</h3>
          <p>{t("T-6056")}</p>
          {!row.purchases.length && <p>{empty}</p>}
          {row.purchases.map((item) => (
            <PurchaseOrder
              key={item.id}
              item={item}
              editionId={row.editionId}
              owner={owner}
              decides={decides}
            />
          ))}
          {owner && <PurchaseForm row={row} />}
        </>
      )}
    </article>
  );
}
