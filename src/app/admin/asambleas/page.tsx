import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import {
  assemblyOverview,
  listAssemblyRepresentation,
  listCommitteeRepresentation,
  listTermAssemblies,
} from "@/modules/participation";
import { getPeopleByIds } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { AdjustRequirement } from "./_ui/AdjustRequirement";
import { AssemblyCards } from "./_ui/AssemblyCards";
import { CommitteeRepresentation } from "./_ui/CommitteeRepresentation";
import { Compliance } from "./_ui/Compliance";

// Asambleas del término para GH (ADR-024, ADR-028, ADR-035): las asambleas, el cumplimiento por
// persona y el ajuste individual del requisito con motivo.

export const metadata: Metadata = { title: tList("T-665")[0] };

export default async function AssembliesPage({ searchParams }: PageProps<"/admin/asambleas">) {
  await requireAdminActor("/admin/asambleas");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) return <NoTerms title={t("T-637", { término: "" })} message={t("T-548")} />;
  const [assemblies, overview, committeeRepresentation, byAssembly] = await Promise.all([
    listTermAssemblies(term.id),
    assemblyOverview(term),
    listCommitteeRepresentation(term.id),
    listAssemblyRepresentation(term.id),
  ]);
  const action = single(search.accion);
  const personId = single(search.personId);
  const error = single(search.error) === "T-260" ? t("T-260") : single(search.error);
  const savedId = single(search.guardado);
  const savedPerson = savedId ? (await getPeopleByIds([savedId])).get(savedId) : undefined;
  const base = `/admin/asambleas?termId=${term.id}`;
  const target =
    action === "ajustar" ? overview.find((row) => row.personId === personId) : undefined;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-637", { término: term.code })}</h1>
          <DoneNotice look="blue">
            {savedId ? t("T-641", { nombre: savedPerson?.fullName.trim() ?? "" }) : null}
          </DoneNotice>
          <ErrorNotice>{action ? null : error}</ErrorNotice>
        </div>
        <TermFilter action="/admin/asambleas" term={term} terms={terms} />
      </header>
      <AssemblyCards assemblies={assemblies} termId={term.id} representation={byAssembly} />
      <CommitteeRepresentation rows={committeeRepresentation} />
      <Compliance rows={overview} base={base} requested={single(search.filtro)} />
      {target ? (
        <AdjustRequirement target={target} termId={term.id} base={base} error={error} />
      ) : null}
    </div>
  );
}
