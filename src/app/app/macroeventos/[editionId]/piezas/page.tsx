import { createId } from "@paralleldrive/cuid2";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single, withQuery } from "@/app/_lib/search";
import { CreativeDetails } from "@/app/admin/_kit/CreativeDetails";
import { CreativeForm } from "@/app/admin/comites/[slug]/_ui/CreativeForm";
import { listCreativeApprovals } from "@/modules/comms";
import { getMacroeventEdition } from "@/modules/events";
import { requireActor } from "@/modules/identity";
import { boardApprovalLabel } from "@/modules/people";
import { REVIEW_FILE_MAX_BYTES, reviewId } from "@/shared/adapters/review-file";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";
import { Button, buttonClass } from "@/shared/ui/Button";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { publishEditionPieceAction, submitEditionPieceAction } from "./actions";

export const metadata: Metadata = { title: t("T-5900") };
const tones = { PENDING: "aviso", APPROVED: "exito", REJECTED: "error" } as const;

type Piece = Awaited<ReturnType<typeof listCreativeApprovals>>[number];

function PieceCard({ piece, editionId }: { piece: Piece; editionId: string }) {
  const [, record, recorded] = tList("T-5182");
  return (
    <article id={piece.id} className="grid min-w-0 gap-3 rounded-tarjeta bg-superficie p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>{piece.title}</h3>
        <Badge tone={tones[piece.status]}>
          {piece.publishedAt ? recorded : boardApprovalLabel(piece.status)}
        </Badge>
      </div>
      <CreativeDetails piece={piece} />
      {piece.status === "APPROVED" && !piece.publishedAt && (
        <ActionForm action={publishEditionPieceAction}>
          <input type="hidden" name="editionId" value={editionId} />
          <input type="hidden" name="pieceId" value={piece.id} />
          <Button variant="secundaria" type="submit">
            {record}
          </Button>
        </ActionForm>
      )}
    </article>
  );
}

export default async function EditionPieces({
  params,
  searchParams,
}: PageProps<"/app/macroeventos/[editionId]/piezas">) {
  const { editionId } = await params;
  if (!reviewId.safeParse(editionId).success) notFound();
  const path = `/app/macroeventos/${editionId}/piezas`;
  const actor = await requireActor(path);
  const rows = await listCreativeApprovals({ personId: actor.personId, editionId }).catch(
    (error: unknown) => {
      if (error instanceof DomainError) notFound();
      throw error;
    },
  );
  const edition = await getMacroeventEdition(editionId);
  if (!edition) notFound();
  const query = await searchParams;
  const [request, sent, empty, back] = tList("T-5903");
  const saved = single(query.guardado);
  const error = single(query.error);
  const opened = single(query.nueva) === "1" || !rows.length;
  const id = createId();
  return (
    <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
      <AppLink
        href="/app/macroeventos"
        className={buttonClass({ variant: "enlace", className: "self-start" })}
      >
        {back}
      </AppLink>
      <ScreenHeader
        title={t("T-5900")}
        description={`${edition.eventName} · ${edition.name}`}
        actions={
          !opened ? (
            <AppLink href={withQuery(path, { nueva: "1" })} className={buttonClass({})}>
              {request}
            </AppLink>
          ) : null
        }
      />
      {error && <Banner tone="error" title={error} />}
      {saved && (
        <Banner tone="exito" title={saved === "pieza" ? tList("T-5179")[2] : tList("T-5182")[2]} />
      )}
      <p className="max-w-prose text-secundario text-tinta-secundaria">{t("T-5901")}</p>
      <div
        className={
          opened && rows.length ? "grid items-start gap-5 lg:grid-cols-2" : "grid max-w-3xl gap-5"
        }
      >
        {opened && (
          <section className="min-w-0 rounded-tarjeta bg-superficie">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
              <h2>{request}</h2>
              {rows.length > 0 && (
                <AppLink href={path} className={buttonClass({ variant: "enlace" })}>
                  {t("T-254")}
                </AppLink>
              )}
            </div>
            <CreativeForm
              editionId={editionId}
              key={id}
              id={id}
              maxBytes={REVIEW_FILE_MAX_BYTES}
              channelHelp={t("T-5902")}
              submitAction={submitEditionPieceAction}
            />
          </section>
        )}
        <section className="grid min-w-0 gap-3" aria-labelledby="enviadas">
          <h2 id="enviadas">{sent}</h2>
          {rows.length === 0 && <p className="text-secundario text-tinta-secundaria">{empty}</p>}
          {rows.map((row) => (
            <PieceCard key={row.id} piece={row} editionId={editionId} />
          ))}
        </section>
      </div>
    </div>
  );
}
