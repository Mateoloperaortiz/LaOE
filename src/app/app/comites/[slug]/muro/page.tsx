import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { loadCommitteeWall } from "@/app/_reads/committee";
import { requireActor } from "@/modules/identity";
import { SuccessMoment } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { GoalProgress } from "../../../_ui/GoalProgress";
import { Section } from "../../../_ui/Section";
import { ApplauseCard } from "./_ui/ApplauseCard";
import { ApplauseForm } from "./_ui/ApplauseForm";

// El muro del comité (ADR-176): lo ven sus miembros del semestre. Trae los aplausos entre personas
// con la actividad prendida (ADR-175), los reconocimientos formales del comité y sus metas.

export const metadata: Metadata = { title: tList("T-4972")[3] };

export default async function CommitteeWallPage({
  params,
  searchParams,
}: PageProps<"/app/comites/[slug]/muro">) {
  const { slug } = await params;
  const search = await searchParams;
  const actor = await requireActor(`/app/comites/${slug}/muro`);
  const wall = await loadCommitteeWall(actor.personId, slug);
  if (!wall) notFound();
  const { committee, applause, recognitions, goals, mates } = wall;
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
        <ApplauseForm slug={slug} committeeId={committee.id} mates={mates} />
      </section>

      {goals.length > 0 ? (
        <Section id="muro-metas" title={goalsTitle} gap={3}>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {goals.map((goal) => (
              <li key={goal.id} className="flex flex-col gap-2 rounded-tarjeta bg-superficie p-4">
                <GoalProgress goal={goal} />
                {goal.done ? <SuccessMoment momentKey={`meta:${goal.id}`} size="md" /> : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section id="muro-aplausos" title={applauseTitle} gap={3}>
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
      </Section>

      {recognitions.length > 0 ? (
        <Section id="muro-reconocimientos" title={recognitionsTitle} gap={3}>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {recognitions.map((item) => (
              <li key={item.id} className="font-semibold">
                {item.award ? `${item.title} · ${item.award}` : item.title}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
