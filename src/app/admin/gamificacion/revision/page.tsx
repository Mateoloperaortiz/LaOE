import type { Metadata } from "next";
import { requireStepUp } from "@/app/_lib/actor";
import { single } from "@/app/_lib/search";
import { DownloadNotice } from "@/app/admin/_kit/DownloadNotice";
import { resolveTerm } from "@/app/admin/_kit/terms";
import { hasRecentStepUp, requireAdminActor } from "@/modules/identity";
import { listPendingReviews } from "@/modules/participation";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { LabeledField } from "@/shared/ui/LabeledField";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { deliveryStatusLabel } from "../_ui/delivery-labels";
import { evidenceFiles } from "../_ui/evidence-files";
import { AnnulPanel } from "../_ui/ReasonPanel";
import { reviewAction } from "./actions";

// Bandeja de revisión de evidencias (ADR-067): pendientes del término con texto, imágenes y premio
// reservado; aprobar entrega, rechazar con motivo y anular con step-up.

export const metadata: Metadata = { title: tList("T-2405")[2] };

type PendingReview = Awaited<ReturnType<typeof listPendingReviews>>[number];

/** Aprobar o rechazar con motivo una evidencia pendiente. */
function ReviewForms({ participationId, back }: { participationId: string; back: string }) {
  const [approve, reject] = tList("T-2525");
  return (
    <div className="flex flex-wrap items-start gap-4">
      <ActionForm action={reviewAction}>
        <HiddenFields values={{ participationId, decision: "APPROVE", back }} />
        <AdminSubmitButton className="boton-primario min-h-9 px-4 py-1 text-sm">
          {approve}
        </AdminSubmitButton>
      </ActionForm>
      <ActionForm action={reviewAction} className="flex flex-wrap items-end gap-2">
        <HiddenFields values={{ participationId, decision: "REJECT", back }} />
        <LabeledField label={t("T-2526")}>
          <input name="reason" required className={inputClass} />
        </LabeledField>
        <AdminSubmitButton className="boton-secundario min-h-9 px-4 py-1 text-sm">
          {reject}
        </AdminSubmitButton>
      </ActionForm>
    </div>
  );
}

/** Una entrega de la bandeja, con lo que se decide según su estado. Es función y no componente para
 *  que sus enlaces de descarga queden en el árbol de la página. */
function submission(row: PendingReview, back: string, recentStepUp: boolean) {
  const { participation } = row;
  return (
    <li
      key={participation.id}
      className="flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{row.personName}</p>
          <p className="text-sm text-tinta-suave">
            <Link href={`/admin/gamificacion/retos/${row.challenge.id}`} className="underline">
              {row.challenge.title}
            </Link>{" "}
            · {formatDateTime(participation.submittedAt)} ·{" "}
            {deliveryStatusLabel(participation.status)}
          </p>
        </div>
        {row.reward ? (
          <p className="text-sm">
            {t("T-2528", {
              base: row.reward.basePoints,
              extra: row.reward.personalPercent + row.reward.campaignPercent,
              fecha: formatDateTime(participation.submittedAt),
            })}
          </p>
        ) : null}
      </header>

      {participation.evidenceText ? (
        <section aria-label={t("T-2585")}>
          <h3 className="eyebrow text-xs">{t("T-2585")}</h3>
          <p className="whitespace-pre-line text-sm">{participation.evidenceText}</p>
        </section>
      ) : null}

      {evidenceFiles(row.files, back, {
        className: "flex list-none flex-wrap gap-3 p-0 text-sm",
        shortName: true,
      })}

      {participation.status === "PENDING" ? (
        <ReviewForms participationId={participation.id} back={back} />
      ) : null}

      {participation.status === "COMPLETED" ? (
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`${back}&accion=anular&participationId=${participation.id}`}
            className="boton-calido min-h-9 px-4 py-1 text-sm"
          >
            {tList("T-2525")[2]}
          </Link>
          {!recentStepUp ? <p className="text-xs text-tinta-suave">{t("T-2586")}</p> : null}
        </div>
      ) : null}
    </li>
  );
}

export default async function RevisionPage({
  searchParams,
}: PageProps<"/admin/gamificacion/revision">) {
  const actor = await requireAdminActor("/admin/gamificacion/revision");
  const search = await searchParams;
  const all = single(search.todas) === "1";
  const accion = single(search.accion);
  const participationId = single(search.participationId);
  const { terms, term } = await resolveTerm(search.termId);
  const rows = term ? await listPendingReviews(term.id, { all }) : [];
  const filters = tList("T-2531");
  const base = `/admin/gamificacion/revision?termId=${term?.id ?? ""}${all ? "&todas=1" : ""}`;

  // Anular un premio entregado exige step-up: la página vuelve a pedirlo antes de abrir el
  // formulario, como /admin/cierre (T-2586).
  if (accion === "anular" && participationId) {
    requireStepUp(actor, `${base}&accion=anular&participationId=${participationId}`);
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-display-lg">{t("T-2523")}</h1>
        <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
        <ErrorNotice>{single(search.error)}</ErrorNotice>
      </header>

      <DownloadNotice searchParams={search} />
      <ActionForm
        key={JSON.stringify([term?.id ?? "", all])}
        action="/admin/gamificacion/revision"
        method="get"
        className="flex flex-wrap items-end gap-3"
      >
        <LabeledField label={tList("T-2565")[0]}>
          <select
            name="termId"
            defaultValue={term?.id ?? ""}
            className="rounded-xl border-2 border-borde bg-fondo px-3 py-2"
          >
            {terms.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code}
              </option>
            ))}
          </select>
        </LabeledField>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="todas" value="1" defaultChecked={all} />
          {filters[1]}
        </label>
        <AdminSubmitButton type="submit" className="boton-secundario">
          {filters[0]}
        </AdminSubmitButton>
      </ActionForm>

      {rows.length === 0 ? (
        <p className="text-tinta-suave">{t("T-2524")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-4 p-0">
          {rows.map((row) => submission(row, base, hasRecentStepUp(actor)))}
        </ul>
      )}

      {accion === "anular" && participationId ? (
        <AnnulPanel participationId={participationId} back={base} />
      ) : null}
    </div>
  );
}
