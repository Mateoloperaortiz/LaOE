import type { ReactNode } from "react";
import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { type FieldDay, isLate } from "@/app/_reads/field-day";
import { RecordButton } from "@/app/admin/_kit/RecordForm";
import type { InventoryReservationView } from "@/modules/inventory";
import { occasionStatusCell } from "@/modules/participation/admin";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { decideRequestAction } from "../../solicitudes/actions";

/** Un grupo de tarjetas del modo de campo; sin ninguna, no se dibuja. */
export function CardGroup({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode[];
}) {
  if (children.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="etiqueta-corta text-tinta-secundaria">
        {title}
      </h2>
      <ul className="flex list-none flex-col gap-3 p-0">{children}</ul>
    </section>
  );
}

export function OccasionCard({
  occasion,
  counts,
}: {
  occasion: FieldDay["operable"][number];
  counts: FieldDay["counts"][number] | undefined;
}) {
  const [, scan, open] = tList("T-4910");
  const status = occasionStatusCell(occasion.status);
  return (
    <li className="admin-campo-tarjeta">
      <div className="flex items-start justify-between gap-3">
        <p className="text-lg font-semibold">{occasion.title}</p>
        <Insignia background={status.badge}>{status.text}</Insignia>
      </div>
      <p className="text-sm text-tinta-secundaria">
        {formatDateRange(occasion.startsAt, occasion.endsAt)}
        {occasion.location ? ` · ${occasion.location}` : ""}
      </p>
      <p className="text-sm">
        {t("T-4911", { n: counts?.approved ?? 0, p: counts?.pending ?? 0 })}
      </p>
      <div className="admin-campo-acciones">
        <Link href={`/admin/ocasiones/${occasion.id}/anfitrion`} className="boton-primario">
          {scan}
        </Link>
        <Link href={`/admin/ocasiones/${occasion.id}`} className="boton-secundario">
          {open}
        </Link>
      </div>
    </li>
  );
}

/** Aprobar es un toque; rechazar, o aprobar una tardía, pide motivo y se hace en la bandeja. */
export function ExcuseCard({ excuse }: { excuse: FieldDay["excuses"]["rows"][number] }) {
  const [, approve, view] = tList("T-4912");
  return (
    <li className="admin-campo-tarjeta">
      <p className="font-semibold">{excuse.personName}</p>
      <p className="text-sm text-tinta-secundaria">{excuse.detail}</p>
      <div className="admin-campo-acciones">
        {isLate(excuse.payload) ? null : (
          <RecordButton
            action={decideRequestAction}
            hidden={{ requestId: excuse.id, returnTo: "/admin/campo", decision: "APPROVED" }}
            className="boton-primario"
          >
            {approve}
          </RecordButton>
        )}
        <Link href={`/admin/solicitudes?solicitud=${excuse.id}`} className="boton-secundario">
          {view}
        </Link>
      </div>
    </li>
  );
}

export function CompetitionCard({
  competition,
}: {
  competition: AdminAreaRoles["competitions"][number];
}) {
  const [, table, judge] = tList("T-4913");
  const href = `/admin/the-games/${competition.competitionId}`;
  return (
    <li className="admin-campo-tarjeta">
      <p className="font-semibold">{competition.name}</p>
      <div className="admin-campo-acciones">
        {competition.operator ? (
          <Link href={href} className="boton-primario">
            {table}
          </Link>
        ) : null}
        {competition.judgeBaseIds.length > 0 ? (
          <Link
            href={`${href}/juez`}
            className={competition.operator ? "boton-secundario" : "boton-primario"}
          >
            {judge}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

/** Lo que hay que entregar o recibir hoy del inventario. */
export function LoanCard({ loan }: { loan: InventoryReservationView }) {
  const [, handOver, receive] = tList("T-5070");
  const isOut = loan.status === "OUT";
  return (
    <li className="admin-campo-tarjeta">
      <p className="text-lg font-semibold">{loan.scopeLabel}</p>
      <p className="text-sm text-tinta-secundaria">
        {loan.collectorName} · {formatDateRange(isOut ? loan.endsAt : loan.startsAt, null)}
      </p>
      <div className="admin-campo-acciones">
        <Link href={`/admin/inventario/entregas?reserva=${loan.id}`} className="boton-primario">
          {isOut ? receive : handOver}
        </Link>
      </div>
    </li>
  );
}
