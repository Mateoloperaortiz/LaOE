import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { ResultBanner } from "@/app/admin/_kit/ResultBanner";
import { listEditionRefs } from "@/modules/events";
import { currentSeatAuthority, getPeopleByIds } from "@/modules/people";
import {
  editionClosure,
  editionHandovers,
  editionLog,
  templateQuestions,
} from "@/modules/permanence";
import { tList } from "@/shared/copy";
import { formatDate, formatDateTime, todayKey } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { EmptyState } from "@/shared/ui/States";
import { EntryForm } from "../../_ui/EntryForm";
import { History } from "../../_ui/History";
import { type People, personName } from "../../_ui/person-name";
import { closeEditionAction, saveEditionEntryAction } from "../../actions";

// El seguimiento de una edición de macroevento (ADR-197): el plan del mes con las direcciones
// generales y las reuniones con Desarrollo Estudiantil, que escribe la Presidencia, y el estado del
// empalme de cada cargo de la mesa. Sin todos los empalmes, el seguimiento no se cierra.

const [titulo] = tList("T-5137");
export const metadata: Metadata = { title: titulo };

/** El empalme de cada cargo de la mesa: sin todos, el seguimiento no se cierra. */
function Handovers({
  editionId,
  handovers,
  people,
  canClose,
}: {
  editionId: string;
  handovers: Awaited<ReturnType<typeof editionHandovers>>;
  people: People;
  canClose: boolean;
}) {
  const [, , , , , empalmesTitulo, entregado, falta, cerrar] = tList("T-5137");
  return (
    <section aria-labelledby="edicion-empalmes" className="flex flex-col gap-3">
      <h2 id="edicion-empalmes" className="text-display-md">
        {empalmesTitulo}
      </h2>
      {handovers.length === 0 ? (
        <EmptyState title={tList("T-5137")[11]} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {handovers.map((item) => (
            <li key={item.roleCode} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{item.roleLabel}</span>
              <span className="text-tinta-secundaria">
                {item.holders.map((id) => personName(people, id)).join(", ")}
              </span>
              <Badge tone={item.entry ? "exito" : "aviso"}>
                {item.entry
                  ? entregado.replace(
                      "{fecha}",
                      formatDate(new Date(`${item.entry.occurredOn}T12:00:00Z`)),
                    )
                  : falta}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {canClose ? (
        <form action={closeEditionAction}>
          <input type="hidden" name="editionId" value={editionId} />
          <Button type="submit" variant="secundaria" area="operacion">
            {cerrar}
          </Button>
        </form>
      ) : null}
    </section>
  );
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/cap/ediciones/[id]">) {
  const { id } = await params;
  const roles = await requireAdminAreaRoles(`/admin/cap/ediciones/${id}`);
  if (!roles.readsCapLog) redirect("/admin");
  const edition = (await listEditionRefs([id])).get(id);
  if (!edition) notFound();
  const query = await searchParams;
  const [log, handovers, closure, planQuestions, meetingQuestions, presidency] = await Promise.all([
    editionLog(id),
    editionHandovers(id),
    editionClosure(id),
    templateQuestions("EDITION_PLAN"),
    templateQuestions("EDITION_MEETING"),
    currentSeatAuthority(roles.actor.personId, "PRESIDENT"),
  ]);
  const writes = presidency === "HOLDER" && !closure;
  const people = await getPeopleByIds([
    ...new Set([
      ...log.flatMap((entry) => (entry.authorId ? [entry.authorId] : [])),
      ...handovers.flatMap((item) => item.holders),
    ]),
  ]);
  const month = todayKey().slice(0, 7);
  const plan = log.find((entry) => entry.kind === "EDITION_PLAN" && entry.month === month);
  const [
    ,
    planTitulo,
    reunionTitulo,
    fechaReunion,
    guardar,
    ,
    ,
    ,
    ,
    cerrado,
    historia,
    vacio,
    volver,
  ] = tList("T-5137");

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={`${edition.eventName} · ${edition.name}`} description={titulo} />
      <p className="text-sm">
        <Link href="/admin/cap/ediciones">{volver}</Link>
      </p>
      <ResultBanner query={query} />
      {closure ? (
        <Banner tone="info" title={cerrado.replace("{fecha}", formatDateTime(closure.closedAt))} />
      ) : null}

      <Handovers editionId={id} handovers={handovers} people={people} canClose={writes} />

      {writes ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <EntryForm
            id="ed-plan"
            title={planTitulo.replace("{mes}", month)}
            submit={guardar}
            action={saveEditionEntryAction}
            target={{ editionId: id, kind: "EDITION_PLAN", month }}
            questions={planQuestions}
            answers={plan?.answers}
          />
          <EntryForm
            id="ed-reunion"
            title={reunionTitulo}
            submit={guardar}
            action={saveEditionEntryAction}
            target={{ editionId: id, kind: "EDITION_MEETING" }}
            questions={meetingQuestions}
            dateLabel={fechaReunion}
          />
        </div>
      ) : null}

      <History
        id="edicion-historia"
        title={historia}
        empty={vacio}
        labels={tList("T-5138")}
        log={log}
        people={people}
      />
    </div>
  );
}
