import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOperator } from "@/app/_authz/occasion";
import { pollLabels } from "@/app/_lib/poll-labels";
import { listPolls } from "@/modules/participation";
import { LivePolls } from "@/modules/participation/components/LivePolls";
import { tList } from "@/shared/copy";

// Una asamblea en el proyector (ADR-180, ADR-181): las consultas que no son borrador, con sus
// resultados en vivo; las secretas abiertas solo dicen cuántos han votado.

export const metadata: Metadata = { title: tList("T-4992")[0] };

export default async function AssemblyPresentationPage({
  params,
}: PageProps<"/presentar/asamblea/[id]">) {
  const { id } = await params;
  const found = await requireOperator(id, `/presentar/asamblea/${id}`);
  if (!found || found.occasion.kind !== "ASSEMBLY") notFound();
  const polls = await listPolls(id);
  return (
    <>
      <h1 className="presentacion-titulo">{found.occasion.title}</h1>
      <LivePolls
        url={`/api/asambleas/${id}/vivo?vista=proyector`}
        initial={polls}
        occasionId={id}
        labels={{ ...pollLabels(), empty: "" }}
        big
      />
    </>
  );
}
