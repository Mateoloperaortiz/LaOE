import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { ResultBanner } from "@/app/admin/_kit/ResultBanner";
import { currentSeatAuthority, getPeopleByIds, listCommitteesForSelection } from "@/modules/people";
import { listCommitteeLog, listCompanions, templateQuestions } from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { EntryForm } from "../_ui/EntryForm";
import { History } from "../_ui/History";
import { personName } from "../_ui/person-name";
import { saveCapEntryAction } from "../actions";

// La bitácora de un comité (ADR-197): el plan del mes y una nota por reunión, que escribe su
// acompañante del CAP (o la Presidencia), y la historia. La leen la Presidencia y el CAP.

const [titulo] = tList("T-5130");
export const metadata: Metadata = { title: titulo };

export default async function Page({ params, searchParams }: PageProps<"/admin/cap/[slug]">) {
  const { slug } = await params;
  const roles = await requireAdminAreaRoles(`/admin/cap/${slug}`);
  if (!roles.readsCapLog) redirect("/admin");
  const committee = (await listCommitteesForSelection()).find((item) => item.slug === slug);
  const term = await getCurrentTerm();
  if (!committee || !term) notFound();
  const query = await searchParams;
  const [companions, log, planQuestions, meetingQuestions, presidency] = await Promise.all([
    listCompanions(term.id),
    listCommitteeLog(committee.id),
    templateQuestions("CAP_PLAN"),
    templateQuestions("CAP_MEETING"),
    currentSeatAuthority(roles.actor.personId, "PRESIDENT"),
  ]);
  const companionId = companions.get(committee.id);
  const writes = presidency === "HOLDER" || companionId === roles.actor.personId;
  const people = await getPeopleByIds([
    ...new Set([
      ...(companionId ? [companionId] : []),
      ...log.flatMap((entry) => (entry.authorId ? [entry.authorId] : [])),
    ]),
  ]);
  const month = todayKey().slice(0, 7);
  const plan = log.find((entry) => entry.kind === "CAP_PLAN" && entry.month === month);

  const [, , , , , acompanante, volver] = tList("T-5130");
  const [planTitulo, guardarPlan, reunionTitulo, fechaReunion, guardarNota, historia, vacio] =
    tList("T-5132");

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title={committee.name}
        description={`${acompanante}: ${personName(people, companionId)}`}
      />
      <p className="text-sm">
        <Link href="/admin/cap">{volver}</Link>
      </p>
      <ResultBanner query={query} />

      {writes ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <EntryForm
            id="plan"
            title={planTitulo.replace("{mes}", month)}
            submit={guardarPlan}
            action={saveCapEntryAction}
            target={{ slug: committee.slug, committeeId: committee.id, kind: "CAP_PLAN", month }}
            questions={planQuestions}
            answers={plan?.answers}
          />
          <EntryForm
            id="reunion"
            title={reunionTitulo}
            submit={guardarNota}
            action={saveCapEntryAction}
            target={{ slug: committee.slug, committeeId: committee.id, kind: "CAP_MEETING" }}
            questions={meetingQuestions}
            dateLabel={fechaReunion}
          />
        </div>
      ) : null}

      <History
        id="bitacora-historia"
        title={historia}
        empty={vacio}
        labels={tList("T-5133")}
        log={log}
        people={people}
      />
    </div>
  );
}
