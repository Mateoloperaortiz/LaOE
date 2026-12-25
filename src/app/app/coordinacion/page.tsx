import { single } from "@/app/_lib/search";
import { parseDayKey, visibleDays } from "@/app/admin/_kit/calendar-grid";
import { requireActor } from "@/modules/identity";
import { reportedConflictsFor, weeklyScheduleConflicts } from "@/modules/participation";
import { tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { PendingConflict, ReportedConflict } from "./_ui/Conflicts";
import { Spaces } from "./Spaces";

export default async function CoordinationPage({ searchParams }: PageProps<"/app/coordinacion">) {
  const actor = await requireActor("/app/coordinacion");
  const search = await searchParams;
  const date = parseDayKey(single(search.fecha)) ?? todayKey();
  const day = visibleDays("semana", date)[0] ?? date;
  const [pairs, reported] = await Promise.all([
    weeklyScheduleConflicts(actor.personId, day),
    reportedConflictsFor(actor.personId),
  ]);
  const [
    title,
    weeklyTitle,
    weekOf,
    showWeek,
    ,
    ,
    reportsTitle,
    ,
    ,
    ,
    ,
    emptyWeek,
    ,
    emptyReports,
  ] = tList("T-5195");
  const [, , , , saved] = tList("T-5201");
  const reportedKeys = new Set(reported.map((r) => r.pairKey));
  const open = pairs.filter((p) => !reportedKeys.has(p.pairKey));
  return (
    <div className="grid gap-6">
      <h1>{title}</h1>
      {single(search.error) && <p role="alert">{single(search.error)}</p>}
      {single(search.guardado) && <output>{saved}</output>}
      <section aria-labelledby="cruces" className="grid gap-3">
        <h2 id="cruces">{weeklyTitle}</h2>
        <form className="flex flex-wrap items-end gap-3" action="/app/coordinacion" method="get">
          <label>
            {weekOf}
            <input className="campo block" type="date" required name="fecha" defaultValue={day} />
          </label>
          <button type="submit" className="boton-secundario">
            {showWeek}
          </button>
        </form>
        {!open.length && <p>{emptyWeek}</p>}
        {open.map((pair) => (
          <PendingConflict key={pair.pairKey} conflict={pair} day={day} />
        ))}
        <h3>{reportsTitle}</h3>
        {!reported.length && <p>{emptyReports}</p>}
        {reported.map((conflict) => (
          <ReportedConflict key={conflict.id} conflict={conflict} day={day} />
        ))}
      </section>
      <Spaces personId={actor.personId} day={day} />
    </div>
  );
}
