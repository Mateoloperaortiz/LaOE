import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { listCommitteeRecognitions } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { dayKeyFor, listActiveGoals, listCommitteeApplause } from "@/modules/participation";
import { listCommitteeMates, listInternalRoster } from "@/modules/people";
import { MomentoExito } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { GoalProgress } from "../../../_ui/GoalProgress";
import { ApplauseCard } from "./_ui/ApplauseCard";
import { ApplauseForm } from "./_ui/ApplauseForm";

// El muro del comité (ADR-176): lo ven sus miembros del semestre. Trae los aplausos entre personas
// con la actividad prendida (ADR-175), los reconocimientos formales del comité y sus metas.

export const metadata: Metadata = { title: tList("T-4972")[3] };

export default async function MuroPage({
  params,
  searchParams,
}: PageProps<"/app/comites/[slug]/muro">) {
  const { slug } = await params;
  const search = await searchParams;
  const actor = await requireActor(`/app/comites/${slug}/muro`);
  const roster = await listInternalRoster(slug);
  if (!roster?.term) notFound();
  const { committee, term, members } = roster;
  if (!members.some((member) => member.personId === actor.personId)) notFound();
  const [applause, recognitions, goals, mates] = await Promise.all([
    listCommitteeApplause(committee.id, term.id),
    // Solo los reconocimientos ya publicados en la cartelera: esos ya son públicos.
    listCommitteeRecognitions(committee.id, term.id).then((rows) =>
      rows.filter((row) => row.announcementId !== null),
    ),
    listActiveGoals([committee.id], dayKeyFor(new Date())),
    listCommitteeMates(committee.id, term.id),
  ]);
  const committeeGoals = goals.filter((goal) => goal.committeeId === committee.id);
  const [applaud, , , applauseTitle, recognitionsTitle, goalsTitle, noApplause] = tList("T-4972");
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <h1 className="titulo-pantalla">{t("T-4967", { comité: committee.name })}</h1>

      <section
        aria-labelledby="muro-aplaudir"
        className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-4"
      >
        <h2 id="muro-aplaudir" className="titulo-seccion">
          {applaud}
        </h2>
        <DoneNotice>{single(search.aplauso) === "1" ? t("T-259") : null}</DoneNotice>
        <ErrorNotice>{single(search.error)}</ErrorNotice>
        <ApplauseForm
          slug={slug}
          committeeId={committee.id}
          mates={mates.filter((mate) => mate.id !== actor.personId)}
        />
      </section>

      {committeeGoals.length > 0 ? (
        <section aria-labelledby="muro-metas" className="flex flex-col gap-3">
          <h2 id="muro-metas" className="titulo-seccion">
            {goalsTitle}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {committeeGoals.map((goal) => (
              <li key={goal.id} className="flex flex-col gap-2 rounded-tarjeta bg-superficie p-4">
                <GoalProgress goal={goal} />
                {goal.done ? <MomentoExito clave={`meta:${goal.id}`} tamano="md" /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="muro-aplausos" className="flex flex-col gap-3">
        <h2 id="muro-aplausos" className="titulo-seccion">
          {applauseTitle}
        </h2>
        {applause.length === 0 ? (
          <p className="text-tinta-secundaria">{noApplause}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {applause.map((item) => (
              <ApplauseCard
                key={item.id}
                applause={item}
                slug={slug}
                own={item.fromPersonId === actor.personId}
              />
            ))}
          </ul>
        )}
      </section>

      {recognitions.length > 0 ? (
        <section aria-labelledby="muro-reconocimientos" className="flex flex-col gap-3">
          <h2 id="muro-reconocimientos" className="titulo-seccion">
            {recognitionsTitle}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {recognitions.map((item) => (
              <li key={item.id} className="font-semibold">
                {item.award ? `${item.title} · ${item.award}` : item.title}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
