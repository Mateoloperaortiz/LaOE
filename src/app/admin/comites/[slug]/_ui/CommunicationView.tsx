import { createId } from "@paralleldrive/cuid2";
import { CreativeDetails } from "@/app/_ui/CreativeDetails";
import { CreativeForm } from "@/app/admin/_kit/CreativeForm";
import type { listCreativeApprovals } from "@/modules/comms";
import type { MemberAnnouncement } from "@/modules/content";
import { boardApprovalLabel, type InternalCommittee } from "@/modules/people";
import { REVIEW_FILE_MAX_BYTES } from "@/shared/adapters/review-file";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { LabeledField } from "@/shared/ui/LabeledField";
import { ErrorNotice } from "@/shared/ui/Notice";
import {
  createCommitteeAnnouncementAction,
  publishCreativeAction,
  submitCreativeAction,
  updateProfileAction,
} from "../actions";
import { AreaSection, DatedList } from "./AreaSection";
import { CommitteePanel } from "./CommitteePanel";
import { areaHref } from "./href";

type Piece = Awaited<ReturnType<typeof listCreativeApprovals>>[number];

/**
 * Área Comunicación (ADR-058): las piezas y la cartelera interna (BOARD), y la presentación y el contacto
 * de la ficha (PROFILE); publicar la ficha y el logo siguen con ADMIN.
 */
export function CommunicationView({
  committee,
  announcements,
  pieces,
  directors,
  canManageBoard,
  canEditProfile,
  action,
  error,
}: {
  committee: InternalCommittee;
  announcements: MemberAnnouncement[];
  directors: { id: string; name: string | null }[];
  pieces: Piece[];
  canManageBoard: boolean;
  canEditProfile: boolean;
  action: string;
  error: string;
}) {
  const { slug } = committee;
  const panel = canManageBoard ? action : "";
  return (
    <div className="flex flex-col gap-8">
      {canManageBoard ? <Pieces slug={slug} pieces={pieces} /> : null}
      {panel === "pieza" ? (
        <ResourcePanel
          title={tList("T-5178")[5]}
          closeHref={areaHref(slug, "comunicacion")}
          closeLabel={t("T-291")}
        >
          <CreativeForm
            directors={directors}
            id={createId()}
            maxBytes={REVIEW_FILE_MAX_BYTES}
            uploadPath={`/api/piezas/subidas/${slug}`}
            successPath={areaHref(slug, "comunicacion", { guardado: "pieza" })}
            submitAction={submitCreativeAction.bind(null, slug)}
          />
        </ResourcePanel>
      ) : null}
      {canManageBoard ? <Board committee={committee} announcements={announcements} /> : null}
      {canEditProfile ? <Profile committee={committee} error={action === "" ? error : ""} /> : null}
      {panel === "anuncio" ? <AnnouncementPanel committee={committee} error={error} /> : null}
    </div>
  );
}

function Pieces({ slug, pieces }: { slug: string; pieces: Piece[] }) {
  const [title, , , , , request] = tList("T-5178");
  const [publish, record] = tList("T-5182");
  return (
    <AreaSection
      title={title}
      action={
        <Link href={areaHref(slug, "comunicacion", { accion: "pieza" })} className="boton-primario">
          {request}
        </Link>
      }
    >
      <Link href="/app/mercadeo">{tList("T-5186")[0]}</Link>
      {pieces.length > 0 && (
        <ul className="grid list-none gap-3 p-0">
          {pieces.map((piece) => (
            <li
              key={piece.id}
              className="grid gap-2 rounded-xl border border-borde bg-fondo px-4 py-3"
            >
              <h3 className="font-semibold">{piece.title}</h3>
              {piece.status === "PENDING" && <p>{boardApprovalLabel(piece.status)}</p>}
              <CreativeDetails piece={piece} />
              {piece.status === "APPROVED" && !piece.publishedAt && (
                <ActionForm action={publishCreativeAction}>
                  <HiddenFields values={{ slug, pieceId: piece.id }} />
                  <AdminSubmitButton type="submit" className="boton-secundario">
                    {piece.channel === null ? publish : record}
                  </AdminSubmitButton>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
    </AreaSection>
  );
}

function Board({
  committee,
  announcements,
}: {
  committee: InternalCommittee;
  announcements: MemberAnnouncement[];
}) {
  const [title, newAnnouncement] = tList("T-2182");
  return (
    <AreaSection
      title={title}
      action={
        <Link
          href={areaHref(committee.slug, "comunicacion", { accion: "anuncio" })}
          className="boton-primario"
        >
          {newAnnouncement}
        </Link>
      }
    >
      <DatedList
        empty={t("T-702", { comité: committee.name })}
        items={announcements.map((row) => ({
          id: row.id,
          title: row.title,
          date: formatDateTime(row.publishedAt),
        }))}
      />
    </AreaSection>
  );
}

function Profile({ committee, error }: { committee: InternalCommittee; error: string }) {
  return (
    <AreaSection title={tList("T-2182")[2]}>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2184")}</p>
      <ActionForm action={updateProfileAction} className="flex max-w-prose flex-col gap-4">
        <input type="hidden" name="slug" value={committee.slug} />
        <ErrorNotice>{error}</ErrorNotice>
        <LabeledField label={t("T-277")}>
          <textarea
            name="presentation"
            rows={8}
            defaultValue={committee.presentation ?? ""}
            className={`${inputClass} font-mono text-sm`}
          />
        </LabeledField>
        <LabeledField label={t("T-278")}>
          <input
            name="contactUrl"
            type="url"
            defaultValue={committee.contactUrl ?? ""}
            className={inputClass}
          />
        </LabeledField>
        <div>
          <AdminSubmitButton type="submit" className="boton-primario">
            {t("T-253")}
          </AdminSubmitButton>
        </div>
      </ActionForm>
    </AreaSection>
  );
}

function AnnouncementPanel({
  committee: { slug, name },
  error,
}: {
  committee: InternalCommittee;
  error: string;
}) {
  return (
    <CommitteePanel
      frame={{ slug, area: "comunicacion", error }}
      title={tList("T-2182")[1]}
      action={createCommitteeAnnouncementAction}
      submit={t("T-342")}
    >
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2183", { comité: name })}</p>
      <LabeledField label={t("T-335")}>
        <input name="title" required minLength={2} maxLength={140} className={inputClass} />
      </LabeledField>
      <LabeledField label={t("T-336")}>
        <textarea name="body" rows={10} className={`${inputClass} font-mono text-sm`} />
        <span className="text-xs text-tinta-suave">{t("T-337")}</span>
      </LabeledField>
      <AdminCheckbox id="anuncio-push" name="push" label={t("T-1111")} />
    </CommitteePanel>
  );
}
