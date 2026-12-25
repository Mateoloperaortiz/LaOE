import { requireInventoryAccess } from "@/app/_authz/inventory";
import { single, withQuery } from "@/app/_lib/search";
import { listLoanApprovals, listReservations, readCatalog } from "@/modules/inventory";
import { t, tList } from "@/shared/copy";
import { APP_TIME_ZONE, formatDateTime, todayKey } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { SplitView } from "@/shared/ui/SplitView";
import { EmptyState } from "@/shared/ui/States";
import { WorkTable } from "@/shared/ui/WorkTable";
import { reservationTone, statusLabel } from "../_ui/estado";
import { LineaDeTiempo } from "../_ui/LineaDeTiempo";
import { InventarioMarco } from "../_ui/Marco";
import { buildTimeline, timelineDays } from "../_ui/timeline";
import { LoanRequest } from "./_ui/LoanRequest";
import { ReservationPanel } from "./_ui/ReservationPanel";

// Las reservas y los préstamos de toda la OE (ADR-150): quién reservó, quién recoge, el estado y lo
// que falta por devolver. La VP cancela una reserva con su motivo y declara una pérdida con su
// resolución; ninguna de las dos devuelve existencias por sí sola.

export default async function InventarioPrestamosPage({
  searchParams,
}: PageProps<"/admin/inventario/prestamos">) {
  const { session, context } = await requireInventoryAccess(
    "/admin/inventario/prestamos",
    "MANAGE",
  );
  const [query, reservations, items] = await Promise.all([
    searchParams,
    listReservations(session.personId),
    readCatalog(),
  ]);
  const today = todayKey();
  const desde = single(query.desde);
  const days = timelineDays(/^\d{4}-\d{2}-\d{2}$/.test(desde) ? desde : today);
  const timeline = buildTimeline(
    items.filter((item) => item.active),
    reservations,
    days,
    APP_TIME_ZONE,
  );
  const selected = reservations.find((row) => row.id === single(query.reserva));
  const close = "/admin/inventario/prestamos";

  return (
    <InventarioMarco active="prestamos" managerRole={context.managerRole} query={query}>
      <section className="grid gap-3">
        <h2>{tList("T-5189")[0]}</h2>
        {(await listLoanApprovals({ pendingOnly: false })).map((row) => (
          <LoanRequest key={row.id} row={row} />
        ))}
      </section>
      <LineaDeTiempo
        rows={timeline}
        days={days}
        today={today}
        timeZone={APP_TIME_ZONE}
        basePath={close}
      />
      <SplitView
        list={
          <WorkTable
            caption={t("T-4320")}
            columns={[
              { key: "frente", label: t("T-4315") },
              { key: "reservo", label: t("T-4323") },
              { key: "recoge", label: t("T-4324") },
              { key: "desde", label: t("T-4305") },
              { key: "hasta", label: t("T-4306") },
              { key: "estado", label: t("T-4362") },
            ]}
            rows={reservations.map((row) => ({
              id: row.id,
              current: row.id === selected?.id,
              cells: {
                frente: (
                  <Link
                    href={withQuery(close, { reserva: row.id })}
                    scroll={false}
                    className="font-semibold text-tinta no-underline hover:underline"
                  >
                    {row.scopeLabel}
                  </Link>
                ),
                reservo: row.requesterName,
                recoge: row.collectorName,
                desde: formatDateTime(row.startsAt),
                hasta: formatDateTime(row.endsAt),
                estado: (
                  <Badge tone={reservationTone(row)} className="whitespace-nowrap">
                    {statusLabel(row)}
                  </Badge>
                ),
              },
            }))}
            empty={<EmptyState title={t("T-4321")} />}
          />
        }
        detail={selected ? <ReservationPanel reservation={selected} /> : null}
      />
    </InventarioMarco>
  );
}
