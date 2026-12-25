import { createId } from "@paralleldrive/cuid2";
import { requireInventoryAccess } from "@/app/_authz/inventory";
import { single } from "@/app/_lib/search";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/States";
import { Carrito } from "./_ui/Carrito";
import { LoanCard } from "./_ui/LoanCard";
import { ReservationCard } from "./_ui/ReservationCard";
import { requestLoanAction } from "./actions";
import { getMemberInventory, type Reservation, withPendingLines } from "./member-inventory";

// El inventario en Mi OE (ADR-150, ADR-191), pensado para el celular.

function RangeForm({ startsAt, endsAt }: { startsAt: string; endsAt: string }) {
  return (
    <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      {(
        [
          ["desde", t("T-4305"), startsAt],
          ["hasta", t("T-4306"), endsAt],
        ] as const
      ).map(([name, label, value]) => (
        <label key={name} className="flex flex-col gap-1">
          <span className="font-semibold">{label}</span>
          <input
            type="datetime-local"
            name={name}
            defaultValue={value}
            required
            className="campo min-h-11"
          />
        </label>
      ))}
      <button type="submit" className="boton-secundario min-h-11">
        {t("T-4307")}
      </button>
      <p className="text-sm text-tinta-secundaria sm:col-span-3">{t("T-4387")}</p>
    </form>
  );
}

function AvailableItems({
  items,
}: {
  items: Awaited<ReturnType<typeof getMemberInventory>>["items"];
}) {
  return (
    <>
      <ul className="flex list-none flex-col gap-2 p-0">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-tarjeta bg-superficie p-3 sombra-flota"
          >
            <div className="min-w-0">
              <p className="font-semibold">{item.name}</p>
              <p className="text-sm text-tinta-secundaria">
                {item.location} · {item.box}
              </p>
            </div>
            <p className="shrink-0 font-semibold">{item.available}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-tinta-secundaria">{t("T-4319")}</p>
    </>
  );
}

function Header({ canManage, canOperate }: { canManage: boolean; canOperate: boolean }) {
  return (
    <header className="flex flex-col gap-2">
      <h1>{t("T-4300")}</h1>
      <p className="text-tinta-secundaria">{t("T-4304")}</p>
      <Link href="/app/coordinacion#espacios">{tList("T-5196")[0]}</Link>
      {canManage || canOperate ? (
        <div className="flex flex-wrap gap-2">
          {canManage ? (
            <Link href="/admin/inventario" className={buttonClass({ variant: "secundaria" })}>
              {t("T-4303")}
            </Link>
          ) : null}
          {canOperate ? (
            <Link
              href="/admin/inventario/entregas"
              className={buttonClass({ variant: "secundaria" })}
            >
              {t("T-4301")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}

/** Una lista de reservas; las que pidió `requesterId` se pueden cancelar desde aquí. */
function Reservations({
  id,
  title,
  rows,
  requesterId,
}: {
  id: string;
  title: string;
  rows: Reservation[];
  requesterId?: string;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id}>{title}</h2>
      {rows.length === 0 ? (
        <p className="text-tinta-secundaria">{t("T-4321")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {rows.map((row) => (
            <ReservationCard key={row.id} row={row} own={row.requesterId === requesterId} />
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function InventarioPage({ searchParams }: PageProps<"/app/inventario">) {
  const { session, context } = await requireInventoryAccess("/app/inventario");
  const query = await searchParams;
  const inventory = await getMemberInventory(
    session.personId,
    context,
    single(query.desde),
    single(query.hasta),
  );
  const loans = await withPendingLines(inventory);
  const { startsAt, endsAt, range, items, hasCard, sources, inRange, mine } = inventory;
  const labels = tList("T-5189");
  const outcome = single(query.guardado);
  const saved = outcome === "solicitud" ? labels[17] : outcome === "1" ? t("T-4302") : "";
  const error = single(query.error) || (range ? "" : t("T-4408"));
  return (
    <div className="flex flex-col gap-6">
      <Header canManage={context.canManage} canOperate={context.canOperate} />
      {error ? (
        <Banner tone="error" title={error} />
      ) : saved ? (
        <Banner tone="exito" title={saved} />
      ) : null}
      {!hasCard ? (
        <Banner tone="aviso" title={t("T-4104")}>
          <Link href="/app/ajustes#cardUid" className="font-semibold">
            {t("T-4105")}
          </Link>
        </Banner>
      ) : null}
      <RangeForm startsAt={startsAt} endsAt={endsAt} />
      <section aria-labelledby="disponibles" className="flex flex-col gap-3">
        <h2 id="disponibles">{t("T-4309")}</h2>
        {!range ? null : items.length === 0 ? (
          <EmptyState title={t("T-4358")} />
        ) : context.canReserve && sources.length > 0 ? (
          <Carrito
            action={requestLoanAction}
            requestKey={createId()}
            items={items}
            sources={sources}
            startsAt={startsAt}
            endsAt={endsAt}
          />
        ) : (
          <AvailableItems items={items} />
        )}
      </section>
      {loans.length > 0 && (
        <section className="grid min-w-0 grid-cols-1 gap-3">
          <h2>{labels[0]}</h2>
          {loans.map((loan) => (
            <LoanCard key={loan.row.id} loan={loan} />
          ))}
        </section>
      )}
      <Reservations id="reservadas" title={t("T-4320")} rows={inRange} />
      {mine.length > 0 ? (
        <Reservations
          id="mis-reservas"
          title={t("T-4405")}
          rows={mine}
          requesterId={session.personId}
        />
      ) : null}
    </div>
  );
}
