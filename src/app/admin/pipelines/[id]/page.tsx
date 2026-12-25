import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { type SearchParams, single } from "@/app/_lib/search";
import { getBoard, getCard, getPipeline, PIPELINE_KINDS } from "@/modules/crm";
import { assigneeOptions } from "@/modules/crm/admin";
import { Kanban, type KanbanColumn } from "@/modules/crm/components/Kanban";
import { requireAdminActor } from "@/modules/identity";
import { getPrivacyPolicyState } from "@/modules/system";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { formatMoney } from "@/shared/lib/money";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { CardAdmission } from "./_ui/CardAdmission";
import { CardPanel } from "./_ui/CardPanel";
import { loadAdmissionChoices, loadCardDetail } from "./_ui/card";
import { loadNewCardChoices, NewCardPanel } from "./_ui/NewCardPanel";
import { StagesPanel } from "./_ui/StagesPanel";
import { moveCardAction } from "./actions";

// Kanban de un pipeline (ADR-037): columnas por etapa con tarjetas que se mueven con "Mover a…" o
// arrastrando; paneles por URL: ?tarjeta=<id> (con &alta=1 para dar de alta), ?nueva=1 y ?etapas=1.

const ID = /^[a-z0-9-]{10,40}$/;

type Pipeline = NonNullable<Awaited<ReturnType<typeof getPipeline>>>;

export async function generateMetadata({
  params,
}: PageProps<"/admin/pipelines/[id]">): Promise<Metadata> {
  const { id } = await params;
  const pipeline = ID.test(id) ? await getPipeline(id) : null;
  return { title: pipeline?.name ?? tList("T-962")[1] };
}

function daysSince(date: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / 86_400_000));
}

function kanbanColumns(
  board: Awaited<ReturnType<typeof getBoard>>,
  base: string,
  now: Date,
): KanbanColumn[] {
  return board.map(({ id, name, isWon, isLost, cards }) => ({
    id,
    name,
    isWon,
    isLost,
    cards: cards.map((card) => ({
      id: card.id,
      title: card.title,
      subject: card.subjectName,
      edition: card.editionName,
      amount: card.amount !== null ? formatMoney(card.amount) : null,
      owner: card.ownerName,
      days: daysSince(card.enteredStageAt, now),
      closedAt: card.closedAt ? formatDate(card.closedAt) : null,
      href: `${base}?tarjeta=${card.id}`,
    })),
  }));
}

export default async function Page({ params, searchParams }: PageProps<"/admin/pipelines/[id]">) {
  const { id } = await params;
  const base = `/admin/pipelines/${id}`;
  await requireAdminActor(base);
  const pipeline = ID.test(id) ? await getPipeline(id) : null;
  if (!pipeline) {
    notFound();
  }
  const search: SearchParams = await searchParams;
  const tarjetaId = single(search.tarjeta);
  const nueva = single(search.nueva) === "1";
  const etapas = single(search.etapas) === "1";
  const alta = single(search.alta);
  const movida = single(search.movida);
  const error = single(search.error);
  const q = single(search.q).trim();
  const now = new Date();

  const policy = await getPrivacyPolicyState();
  const board = await getBoard(id);
  const card = tarjetaId && ID.test(tarjetaId) ? await getCard(tarjetaId) : null;
  const [assignees, detail, admissionChoices] = await Promise.all([
    card || nueva ? assigneeOptions() : [],
    card ? loadCardDetail(card) : null,
    alta === "1" ? loadAdmissionChoices(now) : null,
  ]);
  const newCardChoices = nueva ? await loadNewCardChoices(q) : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <PipelineHeading pipeline={pipeline} base={base} />
        <DoneNotice look="box">
          {doneMessage({
            movedTo: movida ? board.find((column) => column.id === movida)?.name : undefined,
            saved: single(search.guardado) === "1",
            admitted: alta === "ok" ? card?.subjectName : undefined,
          })}
        </DoneNotice>
        <ErrorNotice look="box">{tarjetaId || nueva || etapas ? null : error}</ErrorNotice>
      </header>

      <Kanban
        columns={kanbanColumns(board, base, now)}
        returnTo={base}
        moveAction={moveCardAction}
      />

      {card && detail ? (
        <CardPanel
          pipelineId={id}
          card={card}
          detail={detail}
          assignees={assignees}
          error={error}
          admission={
            detail.canAdmit ? (
              <CardAdmission
                pipelineId={id}
                card={card}
                policyReady={policy.ready}
                choices={admissionChoices}
              />
            ) : null
          }
        />
      ) : null}
      {newCardChoices ? (
        <NewCardPanel
          pipelineId={id}
          q={q}
          choices={newCardChoices}
          assignees={assignees}
          error={error}
        />
      ) : null}
      {etapas ? <StagesPanel pipelineId={id} stages={board} error={error} /> : null}
      <span className="sr-only">{tList("T-971")[0]}</span>
    </div>
  );
}

function doneMessage({
  movedTo,
  saved,
  admitted,
}: {
  movedTo: string | undefined;
  saved: boolean;
  admitted: string | undefined;
}): string | null {
  if (movedTo !== undefined) return t("T-992", { etapa: movedTo });
  if (!saved) return null;
  return admitted === undefined ? t("T-259") : t("T-990", { nombre: admitted });
}

function PipelineHeading({ pipeline, base }: { pipeline: Pipeline; base: string }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-display-lg">{pipeline.name}</h1>
        <Insignia fondo="sky">
          {tLabels("T-964", PIPELINE_KINDS)[pipeline.kind] ?? pipeline.kind}
        </Insignia>
        {pipeline.isArchived ? <Insignia fondo="paper">{t("T-995")}</Insignia> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {pipeline.isArchived ? null : (
          <Link href={`${base}?nueva=1`} className="boton-calido min-h-10 px-4 py-2 text-sm">
            {t("T-972")}
          </Link>
        )}
        <Link href={`${base}?etapas=1`} className="boton-secundario min-h-10 px-4 py-2 text-sm">
          {t("T-977")}
        </Link>
        <Link href="/admin/pipelines" className="text-sm underline">
          {tList("T-962")[1]}
        </Link>
      </div>
    </>
  );
}
