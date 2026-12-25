import { single } from "@/app/_lib/search";
import { loadConflicts, requestedWeek } from "@/app/_reads/coordination";
import { requireActor } from "@/modules/identity";
import { tList } from "@/shared/copy";
import { PendingConflict, ReportedConflict } from "./_ui/Conflicts";
import { Spaces } from "./Spaces";

export default async function CoordinationPage({ searchParams }: PageProps<"/app/coordinacion">) {
  const actor = await requireActor("/app/coordinacion");
  const search = await searchParams;
  const day = requestedWeek(single(search.fecha));
  const { open, reported } = await loadConflicts(actor.personId, day);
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
