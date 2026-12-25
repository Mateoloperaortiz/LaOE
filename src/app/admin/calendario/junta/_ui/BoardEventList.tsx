import type { listBoardEventsBetween } from "@/modules/people";
import { tList } from "@/shared/copy";
import { formatDate, formatTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { EmptyState } from "@/shared/ui/States";
import { areaLabel } from "../../_ui/board-area";

type BoardEventRow = Awaited<ReturnType<typeof listBoardEventsBetween>>[number];

function BoardEventItem({
  row,
  editable,
  syncOn,
}: {
  row: BoardEventRow;
  editable: boolean;
  syncOn: boolean;
}) {
  const [, , fromGoogle, edit, openInGoogle, allDay] = tList("T-5118");
  return (
    <li className="admin-calendar-item flex-wrap" data-capa="BOARD" data-area={row.area}>
      <span className="admin-calendar-time">
        {formatDate(row.startsAt)} ·{" "}
        {row.allDay ? allDay : `${formatTime(row.startsAt)}–${formatTime(row.endsAt)}`}
      </span>
      <span>{row.title}</span>
      <Badge tone="neutral">{areaLabel(row.area)}</Badge>
      {row.location ? <span className="text-tinta-secundaria">{row.location}</span> : null}
      {row.origin === "GOOGLE" ? <span className="text-tinta-secundaria">{fromGoogle}</span> : null}
      {row.syncError && syncOn ? <Badge tone="aviso">{tList("T-5119")[3]}</Badge> : null}
      {editable ? (
        <Link
          href={`/admin/calendario/junta?editar=${row.id}`}
          aria-label={`${edit}: ${row.title}`}
        >
          {edit}
        </Link>
      ) : null}
      {row.googleHtmlLink ? (
        <a href={row.googleHtmlLink} target="_blank" rel="noreferrer">
          {openInGoogle}
        </a>
      ) : null}
    </li>
  );
}

export function BoardEventList({
  events,
  canEdit,
  syncOn,
}: {
  events: BoardEventRow[];
  canEdit: (event: BoardEventRow) => boolean;
  /** Si la casa está conectada a Google Calendar. */
  syncOn: boolean;
}) {
  const [upcoming, empty] = tList("T-5118");
  return (
    <section aria-labelledby="junta-proximo" className="flex flex-col gap-3">
      <h2 id="junta-proximo" className="text-display-md">
        {upcoming}
      </h2>
      {events.length === 0 ? (
        <EmptyState title={empty} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {events.map((row) => (
            <BoardEventItem key={row.id} row={row} editable={canEdit(row)} syncOn={syncOn} />
          ))}
        </ul>
      )}
    </section>
  );
}
