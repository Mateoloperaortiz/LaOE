import {
  CHECK_IN_SOURCES,
  CHECK_IN_STATUSES,
  type CheckInRow,
  type CheckInStatus,
  canRequestExcuse,
} from "@/modules/participation";
import { attendanceCell, excuseCell } from "@/modules/participation/admin";
import { t, tLabels, tList } from "@/shared/copy";
import { formatTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DecideCheckIn } from "./DecideCheckIn";

/** Lo que ADMIN puede hacer con un registro según su estado: aprobarlo, rechazarlo o anularlo. */
function RowActions({ checkIn }: { checkIn: CheckInRow }) {
  const look = "boton-secundario min-h-8 px-3 py-1 text-xs";
  return (
    <div className="flex gap-2">
      {checkIn.status === "PENDING" || checkIn.status === "REJECTED" ? (
        <DecideCheckIn checkIn={checkIn} decision="APPROVE" className={look} />
      ) : null}
      {checkIn.status === "PENDING" ? (
        <DecideCheckIn checkIn={checkIn} decision="REJECT" className={look} />
      ) : null}
      {checkIn.status === "APPROVED" ? (
        <Link
          href={`/admin/ocasiones/${checkIn.occasionId}?accion=anular&checkIn=${checkIn.id}`}
          className={look}
        >
          {tList("T-592")[2]}
        </Link>
      ) : null}
    </div>
  );
}

function statusLabel(status: CheckInStatus): string {
  const labels = tLabels("T-597", CHECK_IN_STATUSES);
  return labels[status] ?? status;
}

function StatusFilter({ base, current }: { base: string; current: CheckInStatus | undefined }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <nav aria-label={tList("T-595")[4]} className="flex flex-wrap gap-2 text-sm">
        <Link href={base} className={current ? "underline" : "font-semibold"}>
          {tList("T-639")[0]}
        </Link>
        {CHECK_IN_STATUSES.map((status) => (
          <Link
            key={status}
            href={`${base}?estado=${status}`}
            className={current === status ? "font-semibold" : "underline"}
          >
            {statusLabel(status)}
          </Link>
        ))}
      </nav>
    </div>
  );
}

type CheckInEntry = {
  checkIn: CheckInRow;
  name: string | undefined;
  committees: string[];
  excuse: Parameters<typeof excuseCell>[1];
};

/** Todos los registros de la ocasión, plegados mientras no se filtren por estado. */
export function CheckInsTable({
  occasionId,
  entries,
  status,
  canDecide,
}: {
  occasionId: string;
  entries: CheckInEntry[];
  status: CheckInStatus | undefined;
  canDecide: boolean;
}) {
  const columns = tList("T-595");
  const sourceLabels = tLabels("T-596", CHECK_IN_SOURCES);
  const headClass = "eyebrow py-2 pr-4 text-xs whitespace-nowrap";
  return (
    <section
      aria-label={t("T-594")}
      data-imprimir
      className="rounded-xl border border-borde bg-fondo p-4"
    >
      <details open={Boolean(status)}>
        <summary className="cursor-pointer py-1 font-semibold">
          {t("T-594")} · {entries.length}
        </summary>
        <StatusFilter base={`/admin/ocasiones/${occasionId}`} current={status} />
        {entries.length === 0 ? (
          <p className="text-tinta-suave">{t("T-671")}</p>
        ) : (
          <section
            aria-label={t("T-594")}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: región desplazable accesible con teclado
            tabIndex={0}
            className="admin-table-region min-w-0 overflow-x-auto"
          >
            <table className="admin-data-table w-full text-sm sm:min-w-[56rem]">
              <thead>
                <tr className="text-left">
                  {[...columns, t("T-3577"), t("T-3581")].map((label) => (
                    <th scope="col" key={label} className={headClass}>
                      {label}
                    </th>
                  ))}
                  {canDecide ? <th scope="col" className="py-2" /> : null}
                </tr>
              </thead>
              <tbody>
                {entries.map(({ checkIn, name, committees, excuse }) => (
                  <tr key={checkIn.id} className="border-borde border-t">
                    <td data-label={columns[0]} className="py-2 pr-4 font-semibold sm:min-w-40">
                      {name}
                    </td>
                    <td data-label={columns[1]} className="py-2 pr-4">
                      {committees.join(", ") || "—"}
                    </td>
                    <td data-label={columns[2]} className="py-2 pr-4 sm:whitespace-nowrap">
                      {formatTime(checkIn.at)}
                    </td>
                    <td data-label={columns[3]} className="py-2 pr-4 sm:whitespace-nowrap">
                      {sourceLabels[checkIn.source] ?? checkIn.source}
                    </td>
                    <td data-label={columns[4]} className="py-2 pr-4 sm:whitespace-nowrap">
                      {statusLabel(checkIn.status)}
                    </td>
                    <td data-label={t("T-3577")} className="py-2 pr-4 sm:min-w-48">
                      <span className="whitespace-nowrap">{attendanceCell(checkIn)}</span>
                      {checkIn.attendanceExtent === "PARTIAL" && canRequestExcuse(checkIn) ? (
                        <p className="mt-1 max-w-prose text-xs text-tinta-suave">{t("T-3588")}</p>
                      ) : null}
                    </td>
                    <td
                      data-label={t("T-3581")}
                      className="py-2 pr-4 sm:min-w-44 sm:whitespace-nowrap"
                    >
                      {excuseCell(checkIn, excuse)}
                    </td>
                    {canDecide ? (
                      <td data-label={t("T-1500")} className="py-2">
                        <RowActions checkIn={checkIn} />
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </details>
    </section>
  );
}
