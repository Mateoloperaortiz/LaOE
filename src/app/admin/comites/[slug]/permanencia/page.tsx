import type { Metadata } from "next";
import { requireCommitteeCapability } from "@/app/_authz/committee";
import { type SearchParams, single } from "@/app/_lib/search";
import { NoTerms } from "@/app/admin/_kit/terms";
import { ActionButton } from "@/app/admin/permanencia/_ui/forms";
import { RuleEditorPanel } from "@/app/admin/permanencia/_ui/RuleEditorPanel";
import {
  listCommitteeRecognitions,
  listPendingExcusesForCommittee,
  monthName,
} from "@/modules/crm";
import { listInternalRoster, type RosterMember } from "@/modules/people";
import {
  deviatesFromNominal,
  getTableView,
  listLeaderScores,
  listSnapshots,
} from "@/modules/permanence";
import { TablaReglas } from "@/modules/permanence/components/TablaReglas";
import { getCurrentTerm } from "@/modules/terms";
import { LogoComite } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { Excuses } from "./_ui/Excuses";
import { MemberProgress } from "./_ui/MemberProgress";
import { MonthlyRecognition, RecognizePanel } from "./_ui/MonthlyRecognition";
import { RecordFault } from "./_ui/RecordFault";
import { ScorePanel, Scores } from "./_ui/Scores";
import {
  applyCommitteeTemplateAction,
  copyCommitteeRulesAction,
  deleteCommitteeRuleAction,
  saveCommitteeRuleAction,
} from "./actions";

// Permanencia del comité para su líder (ADR-026, ADR-036): su tabla dentro del nominal, los puntajes
// de sus criterios con observación, el destacado del mes y el progreso de sus miembros.

export async function generateMetadata({
  params,
}: PageProps<"/admin/comites/[slug]/permanencia">): Promise<Metadata> {
  const { slug } = await params;
  const roster = await listInternalRoster(slug);
  return { title: t("T-818", { comité: roster?.committee.name ?? slug }) };
}

export default async function PermanenciaComitePage({
  params,
  searchParams,
}: PageProps<"/admin/comites/[slug]/permanencia">) {
  const { slug } = await params;
  const base = `/admin/comites/${slug}/permanencia`;
  const { isAdmin, roster } = await requireCommitteeCapability(slug, "PERMANENCE", base);
  const committee = roster.committee;
  const term = roster.term ?? (await getCurrentTerm());
  const search = await searchParams;
  if (!term) return <NoTerms title={t("T-818", { comité: committee.name })} />;
  const view = await getTableView({
    termId: term.id,
    scope: "COMMITTEE",
    committeeId: committee.id,
  });
  const [scores, snapshots, recognitions, excuses] = await Promise.all([
    listLeaderScores(term.id, committee.id),
    listSnapshots(term.id),
    listCommitteeRecognitions(committee.id, term.id),
    listPendingExcusesForCommittee(committee.id, term.id),
  ]);

  const nominal = term.permanenceCommitteeNominal;
  const closed = term.permanenceClosedAt !== null;
  const locked = view.lockedAt !== null && !isAdmin;
  const members = roster.members.filter((member) => member.status === "ACTIVE");
  const scoreRules = view.rules.filter((rule) => rule.computation === "LEADER_SCORE");
  const results = new Map(
    snapshots.map((snapshot) => [
      snapshot.personId,
      snapshot.results.find((result) => result.committeeId === committee.id),
    ]),
  );

  // Los paneles solo abren un criterio y una persona de esta tabla (ADR-072).
  const accion = single(search.accion);
  const regla = single(search.regla);
  const editing =
    accion === "editar" ? (view.rules.find((rule) => rule.id === regla) ?? null) : null;
  const scoredRule = scoreRules.find((rule) => rule.id === regla);
  const chosen = members.find((member) => member.personId === single(search.persona));

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-center gap-4">
        <LogoComite slug={committee.logoKey ?? committee.slug} name={committee.name} size={64} />
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-818", { comité: committee.name })}</h1>
          <p className="max-w-prose text-tinta-suave">{t("T-739", { nominal })}</p>
          <DoneNotice look="box">{doneMessage(search, chosen)}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
        </div>
        <Link href={`/admin/comites/${slug}`} className="boton-secundario ml-auto self-start">
          {committee.name}
        </Link>
      </header>
      <DoneNotice look="box">{excuseMessage(single(search.excusa))}</DoneNotice>

      <Excuses slug={slug} excuses={excuses} />
      <RecordFault slug={slug} members={members} />

      {locked ? (
        <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
          {t("T-731", { comité: committee.name })}
        </p>
      ) : null}

      <TablaReglas
        titulo={tList("T-819")[0]}
        nominal={nominal}
        sums={view.sums}
        deviates={deviatesFromNominal(view.sums.veterans, nominal)}
        rules={view.rules}
        lockedAt={view.lockedAt}
        comment={view.comment}
        editHref={locked ? null : (id) => `${base}?accion=editar&regla=${id}`}
        deleteAction={locked ? null : deleteCommitteeRuleAction}
        deleteHidden={{ slug }}
        acciones={
          locked ? null : <TableActions slug={slug} base={base} empty={view.rules.length === 0} />
        }
      />

      <Scores base={base} rules={scoreRules} members={members} scores={scores} closed={closed} />
      <MonthlyRecognition
        base={base}
        committee={committee}
        members={members}
        recognitions={recognitions}
        closed={closed}
      />
      <MemberProgress members={members} results={results} />

      {accion === "puntaje" && chosen && scoredRule ? (
        <ScorePanel
          slug={slug}
          closeHref={base}
          person={chosen}
          rule={scoredRule}
          scores={scores}
        />
      ) : null}

      {accion === "destacado" && !closed ? (
        <RecognizePanel slug={slug} closeHref={base} members={members} />
      ) : null}

      {!locked && (accion === "nueva" || editing) ? (
        <RuleEditorPanel
          rule={editing}
          action={saveCommitteeRuleAction}
          hidden={{ slug }}
          committeeScoped
          closeHref={base}
          error={single(search.error)}
        />
      ) : null}
    </div>
  );
}

/** Qué quedó guardado, según los parámetros con los que volvió la acción. */
function doneMessage(search: SearchParams, person: RosterMember | undefined): string | null {
  if (single(search.guardado) !== "1") return null;
  if (single(search.sancion) === "1") return t("T-5095");
  const referencia = single(search.referencia);
  if (referencia) return t("T-735", { n: referencia });
  const recognized = {
    nombre: person?.fullName ?? "",
    mes: monthName(Number(single(search.mes)) || null),
  };
  switch (single(search.destacado)) {
    case "publicado":
      return t("T-781", recognized);
    case "registrado":
      return t("T-782", recognized);
    default:
      return t("T-259");
  }
}

function excuseMessage(decision: string): string | null {
  if (!decision) return null;
  const [, approved, rejected] = tList("T-876");
  return t("T-2228", {
    estado: (decision === "APPROVED" ? approved : rejected).toLowerCase(),
  });
}

function TableActions({ slug, base, empty }: { slug: string; base: string; empty: boolean }) {
  const [create, copy, reference] = tList("T-715");
  return (
    <>
      <Link href={`${base}?accion=nueva`} className="boton-calido min-h-9 px-3 py-1 text-sm">
        {create}
      </Link>
      {empty ? (
        <>
          <ActionButton action={copyCommitteeRulesAction} fields={{ slug }}>
            {copy}
          </ActionButton>
          <ActionButton action={applyCommitteeTemplateAction} fields={{ slug }}>
            {reference}
          </ActionButton>
        </>
      ) : null}
    </>
  );
}
