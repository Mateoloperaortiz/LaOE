import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { single } from "@/app/_lib/search";
import {
  BOARD_CALENDAR_AREAS,
  type BoardCalendarArea,
  boardCalendarStatus,
  getBoardEvent,
  listBoardEventsBetween,
} from "@/modules/people";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { BoardEventForm } from "./_ui/BoardEventForm";
import { BoardEventList } from "./_ui/BoardEventList";

// El calendario de la junta (ADR-197): quien tiene un cargo de la junta agenda las reuniones de la
// junta y las fechas clave de su área. Lo que nació en la casa se edita aquí; lo que viene de
// Google Calendar, allá. ADMIN lo ve sin agendar: no decide por la junta.

const [titulo] = tList("T-5115");
export const metadata: Metadata = { title: titulo };

const DAY_MS = 86_400_000;

function ResultBanner({ error, result }: { error: string; result: string }) {
  const [, , , , saved, removed] = tList("T-5117");
  if (error) return <Banner tone="error" title={error} />;
  if (result === "1") return <Banner tone="exito" title={saved} />;
  return result === "quitado" ? <Banner tone="exito" title={removed} /> : null;
}

/** Si Google Calendar está conectado, cuándo se leyó por última vez y si algo falló. */
function syncText(status: Awaited<ReturnType<typeof boardCalendarStatus>>): string {
  const [connected, lastRead, off, failed] = tList("T-5119");
  if (!status.configured) return off;
  const read = status.lastPulledAt
    ? lastRead.replace("{fecha}", formatDateTime(status.lastPulledAt))
    : "";
  return `${connected} ${read}${status.lastError ? ` ${failed}` : ""}`;
}

export default async function Page({ searchParams }: PageProps<"/admin/calendario/junta">) {
  const roles = await requireAdminAreaRoles("/admin/calendario/junta");
  if (!roles.isAdmin && !roles.isBoard && roles.boardSeats.length === 0) redirect("/admin");
  const query = await searchParams;
  const editId = single(query.editar);
  const now = Date.now();
  const [events, status, editing] = await Promise.all([
    listBoardEventsBetween(new Date(now - DAY_MS), new Date(now + 400 * DAY_MS)),
    boardCalendarStatus(),
    editId ? getBoardEvent(editId) : null,
  ]);
  const seats = new Set(roles.boardSeats.map((item) => item.seat));
  const canEdit = (row: { origin: string; createdById: string | null; area: BoardCalendarArea }) =>
    row.origin === "CASA" &&
    (row.createdById === roles.actor.personId ||
      seats.has(row.area === "BOARD" ? "PRESIDENT" : row.area));

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={titulo} description={tList("T-5115")[1]} />
      <ResultBanner error={single(query.error)} result={single(query.guardado)} />
      <p className="text-sm text-tinta-secundaria">{syncText(status)}</p>
      {roles.boardSeats.length > 0 ? (
        <BoardEventForm
          event={editing && !editing.cancelledAt && canEdit(editing) ? editing : null}
          areas={BOARD_CALENDAR_AREAS.filter((area) => area === "BOARD" || seats.has(area))}
        />
      ) : null}
      <BoardEventList events={events} canEdit={canEdit} syncOn={status.configured} />
      <p className="text-sm">
        <Link href="/admin/calendario">{tList("T-4918")[0]}</Link>
      </p>
    </div>
  );
}
