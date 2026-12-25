import type { Metadata } from "next";
import type { ReactNode } from "react";
import { resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { peopleBoards, rankCommittees } from "@/modules/participation";
import { listCommitteesByIds } from "@/modules/people";
import { Numeral } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { formatScore, formatShare } from "../_kit/figures";
import { PlainTable } from "../_kit/PlainTable";

// Rankings del término para GH (ADR-008, ADR-024): tableros completos de nuevos, veteranos y comités.

export const metadata: Metadata = { title: tList("T-664")[0] };

type PersonRank = Awaited<ReturnType<ReturnType<typeof peopleBoards>["rank"]>>[number];
type CommitteeRank = Awaited<ReturnType<typeof rankCommittees>>[number];

const cellClass = "py-2 pr-4 tabular-nums";

/** Un tablero con su tabla, o la frase de que todavía no hay a quién ordenar. */
function Board({
  title,
  intro,
  columns,
  children,
}: {
  title: string;
  intro?: string;
  columns: readonly string[];
  children: ReactNode[];
}) {
  const empty = children.length === 0;
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-display-md">{title}</h2>
      {intro && !empty ? <p className="max-w-prose text-sm text-tinta-suave">{intro}</p> : null}
      {empty ? (
        <p className="text-tinta-suave">{t("T-542")}</p>
      ) : (
        <PlainTable label={title} columns={columns}>
          {children}
        </PlainTable>
      )}
    </section>
  );
}

function RankCell({ rank }: { rank: number }) {
  return (
    <td className="py-2 pr-4">
      <Numeral valor={rank} className="text-display-md text-titulo" />
    </td>
  );
}

function PeopleBoard({
  title,
  rows,
  termCode,
}: {
  title: string;
  rows: PersonRank[];
  termCode: Map<string, string>;
}) {
  return (
    <Board title={title} columns={tList("T-636")}>
      {rows.map((item) => (
        <tr key={item.row.personId} className="border-borde border-t">
          <RankCell rank={item.rank} />
          <td className="py-2 pr-4 font-semibold">
            {item.row.anonymized ? (
              t("T-223")
            ) : (
              <Link href={`/admin/personas/${item.row.personId}`}>{item.row.name}</Link>
            )}
          </td>
          <td className="py-2 pr-4">{termCode.get(item.row.firstTermId) ?? ""}</td>
          <td className={cellClass}>{item.total}</td>
        </tr>
      ))}
    </Board>
  );
}

function CommitteeRow({
  item,
  name,
  combined,
}: {
  item: CommitteeRank;
  name: string;
  combined: boolean;
}) {
  const { row } = item;
  return (
    <tr className="border-borde border-t">
      <RankCell rank={item.rank} />
      <td className="py-2 pr-4 font-semibold">{name}</td>
      <td className={cellClass}>
        {row.rankingMetric === "COMBINED"
          ? formatScore(item.total / 100)
          : formatShare(item.total / 10_000)}
      </td>
      {combined ? (
        <>
          <td className={cellClass}>
            {row.ghAverage === null ? t("T-3574") : formatScore(row.ghAverage)}
          </td>
          <td className={cellClass}>{row.activeMembers ?? t("T-3574")}</td>
          <td className={cellClass}>{formatShare(row.attendanceScore)}</td>
        </>
      ) : (
        <td className={cellClass}>{formatShare(row.rawScore)}</td>
      )}
    </tr>
  );
}

export default async function RankingsPage({ searchParams }: PageProps<"/admin/rankings">) {
  await requireAdminActor("/admin/rankings");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-display-lg">{t("T-635", { término: "" })}</h1>
        <p className="text-tinta-suave">{t("T-548")}</p>
      </div>
    );
  }
  // Los dos tableros de personas salen de una sola lectura de los activos (ADR-123).
  const people = peopleBoards(term.id);
  const [nuevos, veteranos, comites] = await Promise.all([
    people.rank("NEW"),
    people.rank("VETERAN"),
    rankCommittees(term.id),
  ]);
  const committees = await listCommitteesByIds(comites.map((item) => item.row.committeeId));
  const committeeName = new Map(committees.map((item) => [item.id, item.name]));
  const termCode = new Map(terms.map((item) => [item.id, item.code]));
  const combined = comites[0]?.row.rankingMetric === "COMBINED";
  const [tabNuevos, tabVeteranos, tabComites] = tList("T-083");

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-display-lg">{t("T-635", { término: term.code })}</h1>
        <TermFilter action="/admin/rankings" label={tList("T-570")[0]} term={term} terms={terms} />
      </header>
      <PeopleBoard title={tabNuevos} rows={nuevos} termCode={termCode} />
      <PeopleBoard title={tabVeteranos} rows={veteranos} termCode={termCode} />
      <Board
        title={tabComites}
        intro={t(combined ? "T-3566" : "T-3572")}
        columns={[tList("T-636")[0], ...tList(combined ? "T-3573" : "T-543")]}
      >
        {comites.map((item) => (
          <CommitteeRow
            key={item.row.committeeId}
            item={item}
            name={item.row.name ?? committeeName.get(item.row.committeeId) ?? ""}
            combined={combined}
          />
        ))}
      </Board>
    </div>
  );
}
