import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { getFormView, getSubmission } from "@/modules/forms";
import { submissionsResource } from "@/modules/forms/admin";
import { requireAdminActor } from "@/modules/identity";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminFact } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { isRecordId } from "@/shared/lib/record-id";
import { answerText } from "../../../_kit/answers";
import { ResourcePage } from "../../../_kit/ResourcePage";

// `?ver=<id>` abre un panel de solo lectura con las respuestas de ese envío (ADR-037).

export async function generateMetadata({
  params,
}: PageProps<"/admin/formularios/[id]/respuestas">): Promise<Metadata> {
  const { id } = await params;
  const view = isRecordId(id) ? await getFormView(id) : null;
  return {
    title: view
      ? `${submissionsResource.names.plural} · ${view.title}`
      : submissionsResource.names.plural,
  };
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/formularios/[id]/respuestas">) {
  const { id } = await params;
  await requireAdminActor(`/admin/formularios/${id}/respuestas`);
  const view = isRecordId(id) ? await getFormView(id) : null;
  if (!view) {
    notFound();
  }
  const search = await searchParams;
  const submissionId = single(search.ver);
  const basePath = `/admin/formularios/${view.id}/respuestas`;
  const submission = isRecordId(submissionId) ? await getSubmission(submissionId) : null;
  const [date, name, email, , , consent] = tList("T-936");
  return (
    <>
      <ResourcePage
        resource={submissionsResource}
        searchParams={search}
        basePath={basePath}
        fixedFilters={{ formId: view.id }}
        title={`${submissionsResource.names.plural} · ${view.title}`}
      />
      {submission ? (
        <ResourcePanel
          title={t("T-946", { formulario: submission.formTitle })}
          closeHref={basePath}
        >
          <dl className="grid gap-4">
            <AdminFact
              label={name}
              value={
                submission.personName ??
                `${submission.firstName ?? ""} ${submission.lastName ?? ""}`.trim()
              }
            />
            <AdminFact label={email} value={submission.email} />
            <AdminFact label={date} value={formatDateTime(submission.createdAt)} />
            <AdminFact
              label={consent}
              value={
                submission.consentAcceptedAt
                  ? formatDateTime(submission.consentAcceptedAt)
                  : tList("T-1058")[1]
              }
            />
            {view.parsedFields.map((field) => (
              <AdminFact
                key={field.key}
                label={field.label}
                value={answerText(submission.answers[field.key])}
              />
            ))}
          </dl>
        </ResourcePanel>
      ) : null}
    </>
  );
}
