import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { ASSEMBLY_POLL_STATUSES, getOccasion, listPollsForMember } from "@/modules/participation";
import { LivePolls } from "@/modules/participation/components/ConsultasEnVivo";
import { t, tLabels, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { PageHeader } from "../../_ui/PageHeader";
import { voteAction } from "./actions";

// Las votaciones de una asamblea desde el celular (ADR-180): vota quien tiene su asistencia
// aprobada, una vez por consulta. Las consultas cambian en vivo (ADR-179).

export const metadata: Metadata = { title: tList("T-5002")[0] };

export default async function AssemblyPage({
  params,
  searchParams,
}: PageProps<"/app/asamblea/[id]">) {
  const { id } = await params;
  const search = await searchParams;
  const actor = await requireActor(`/app/asamblea/${id}`);
  const occasion = await getOccasion(id);
  if (!occasion || occasion.kind !== "ASSEMBLY") notFound();
  const { present, polls } = await listPollsForMember(actor.personId, id);
  const [title, votedText, emptyText, voteLabel, absentText] = tList("T-5002");
  const statuses = tLabels("T-4999", ASSEMBLY_POLL_STATUSES);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title={title} intro={occasion.title} />
      <DoneNotice>{single(search.votado) === "1" ? votedText : null}</DoneNotice>
      <ErrorNotice>{single(search.error)}</ErrorNotice>
      {present ? null : <p className="text-tinta-secundaria">{absentText}</p>}
      <LivePolls
        url={`/api/asambleas/${id}/vivo`}
        initial={polls}
        occasionId={id}
        labels={{
          statuses: { ...statuses },
          votes: t("T-5000"),
          secret: t("T-5001"),
          empty: emptyText,
        }}
        {...(present ? { member: { action: voteAction, vote: voteLabel, voted: votedText } } : {})}
      />
    </div>
  );
}
