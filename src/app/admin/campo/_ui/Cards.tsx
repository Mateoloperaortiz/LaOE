import type { ReactNode } from "react";
import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { occasionStatusCell } from "@/modules/participation/admin";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { decideRequestAction } from "../../solicitudes/actions";
import { type getFieldDay, isLate } from "../data";

type FieldDay = Awaited<ReturnType<typeof getFieldDay>>;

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
  occasion: item,
  counts,
}: {
  occasion: FieldDay["operable"][number];
  counts: FieldDay["counts"][number] | undefined;
}) {
  const [, scan, open] = tList("T-4910");
  const status = occasionStatusCell(item.status);
  return (
    <li className="admin-campo-tarjeta">
      <div className="flex items-start justify-between gap-3">
        <p className="text-lg font-semibold">{item.title}</p>
        <Insignia fondo={status.badge}>{status.text}</Insignia>
      </div>
      <p className="text-sm text-tinta-secundaria">
        {formatDateRange(item.startsAt, item.endsAt)}
        {item.location ? ` · ${item.location}` : ""}
      </p>
      <p className="text-sm">
        {t("T-4911", { n: counts?.approved ?? 0, p: counts?.pending ?? 0 })}
      </p>
      <div className="admin-campo-acciones">
        <Link href={`/admin/ocasiones/${item.id}/anfitrion`} className="boton-primario">
          {scan}
        </Link>
        <Link href={`/admin/ocasiones/${item.id}`} className="boton-secundario">
          {open}
        </Link>
      </div>
    </li>
  );
}

/** Aprobar es un toque; rechazar, o aprobar una tardía, pide motivo y se hace en la bandeja. */
export function ExcuseCard({ excuse: row }: { excuse: FieldDay["excuses"]["rows"][number] }) {
  const [, approve, view] = tList("T-4912");
  return (
    <li className="admin-campo-tarjeta">
      <p className="font-semibold">{row.personName}</p>
      <p className="text-sm text-tinta-secundaria">{row.detail}</p>
      <div className="admin-campo-acciones">
        {isLate(row.payload) ? null : (
          <ActionForm action={decideRequestAction}>
            <AdminFormBody>
              <input type="hidden" name="requestId" value={row.id} />
              <input type="hidden" name="returnTo" value="/admin/campo" />
              <input type="hidden" name="decision" value="APPROVED" />
              <AdminSubmitButton type="submit" className="boton-primario">
                {approve}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
        )}
        <Link href={`/admin/solicitudes?solicitud=${row.id}`} className="boton-secundario">
          {view}
        </Link>
      </div>
    </li>
  );
}

export function CompetitionCard({
  competition: item,
}: {
  competition: AdminAreaRoles["competitions"][number];
}) {
  const [, table, judge] = tList("T-4913");
  const href = `/admin/the-games/${item.competitionId}`;
  return (
    <li className="admin-campo-tarjeta">
      <p className="font-semibold">{item.name}</p>
      <div className="admin-campo-acciones">
        {item.operator ? (
          <Link href={href} className="boton-primario">
            {table}
          </Link>
        ) : null}
        {item.judgeBaseIds.length > 0 ? (
          <Link
            href={`${href}/juez`}
            className={item.operator ? "boton-secundario" : "boton-primario"}
          >
            {judge}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

/** Lo que hay que entregar o recibir hoy del inventario. */
export function LoanCard({ loan: row }: { loan: FieldDay["porEntregar"][number] }) {
  const [, handOver, receive] = tList("T-5070");
  const isOut = row.status === "OUT";
  return (
    <li className="admin-campo-tarjeta">
      <p className="text-lg font-semibold">{row.scopeLabel}</p>
      <p className="text-sm text-tinta-secundaria">
        {row.collectorName} · {formatDateRange(isOut ? row.endsAt : row.startsAt, null)}
      </p>
      <div className="admin-campo-acciones">
        <Link href={`/admin/inventario/entregas?reserva=${row.id}`} className="boton-primario">
          {isOut ? receive : handOver}
        </Link>
      </div>
    </li>
  );
}
