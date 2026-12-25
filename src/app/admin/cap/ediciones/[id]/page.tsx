import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { holdsPresidency } from "@/app/_authz/seats";
import { personNames } from "@/app/_lib/person-names";
import { ResultBanner } from "@/app/admin/_kit/ResultBanner";
import { Section } from "@/app/admin/_kit/Section";
import { editionLabel, listEditionRefs } from "@/modules/events";
import {
  editionClosure,
  editionHandovers,
  editionLog,
  templateQuestions,
} from "@/modules/permanence";
import { tList } from "@/shared/copy";
import { formatDateTime, formatDay, todayKey } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { EmptyState } from "@/shared/ui/States";
import { EntryForm } from "../../_ui/EntryForm";
import { History } from "../../_ui/History";
import { personName } from "../../_ui/person-name";
import { closeEditionAction, saveEditionEntryAction } from "../../actions";

// El seguimiento de una edición de macroevento (ADR-197): el plan del mes con las direcciones
// generales y las reuniones con Desarrollo Estudiantil, que escribe la Presidencia, y el estado del
// empalme de cada cargo de la mesa. Sin todos los empalmes, el seguimiento no se cierra.

const texts = tList("T-5137");
export const metadata: Metadata = { title: texts[0] };

function Handovers({
  editionId,
  handovers,
  names,
  canClose,
}: {
  editionId: string;
  handovers: Awaited<ReturnType<typeof editionHandovers>>;
  names: ReadonlyMap<string, string>;
  canClose: boolean;
}) {
  return (
    <Section id="edicion-empalmes" title={texts[5]}>
      {handovers.length === 0 ? (
        <EmptyState title={texts[11]} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {handovers.map((item) => (
            <li key={item.roleCode} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{item.roleLabel}</span>
              <span className="text-tinta-secundaria">
                {item.holders.map((id) => personName(names, id)).join(", ")}
              </span>
              <Badge tone={item.entry ? "success" : "warning"}>
                {item.entry
                  ? texts[6].replace("{fecha}", formatDay(item.entry.occurredOn))
                  : texts[7]}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {canClose ? (
        <form action={closeEditionAction}>
          <input type="hidden" name="editionId" value={editionId} />
          <Button type="submit" variant="secondary" area="operation">
            {texts[8]}
          </Button>
        </form>
      ) : null}
    </Section>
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
  const [log, handovers, closure, planQuestions, meetingQuestions] = await Promise.all([
    editionLog(id),
    editionHandovers(id),
    editionClosure(id),
    templateQuestions("EDITION_PLAN"),
    templateQuestions("EDITION_MEETING"),
  ]);
  const writes = holdsPresidency(roles) && !closure;
  const names = await personNames([
    ...log.map((entry) => entry.authorId),
    ...handovers.flatMap((item) => item.holders),
  ]);
  const month = todayKey().slice(0, 7);
  const plan = log.find((entry) => entry.kind === "EDITION_PLAN" && entry.month === month);
  const [title, planTitle, meetingTitle, meetingDate, save] = texts;

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={editionLabel(edition)} description={title} />
      <p className="text-sm">
        <Link href="/admin/cap/ediciones">{texts[12]}</Link>
      </p>
      <ResultBanner query={query} />
      {closure ? (
        <Banner tone="info" title={texts[9].replace("{fecha}", formatDateTime(closure.closedAt))} />
      ) : null}

      <Handovers editionId={id} handovers={handovers} names={names} canClose={writes} />

      {writes ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <EntryForm
            id="ed-plan"
            title={planTitle.replace("{mes}", month)}
            submit={save}
            action={saveEditionEntryAction}
            target={{ editionId: id, kind: "EDITION_PLAN", month }}
            questions={planQuestions}
            answers={plan?.answers}
          />
          <EntryForm
            id="ed-reunion"
            title={meetingTitle}
            submit={save}
            action={saveEditionEntryAction}
            target={{ editionId: id, kind: "EDITION_MEETING" }}
            questions={meetingQuestions}
            dateLabel={meetingDate}
          />
        </div>
      ) : null}

      <History
        id="edicion-historia"
        title={texts[10]}
        empty={texts[11]}
        labels={tList("T-5138")}
        log={log}
        names={names}
      />
    </div>
  );
}
