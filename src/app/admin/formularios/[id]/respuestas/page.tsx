import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { getFormView, getSubmission } from "@/modules/forms";
import { submissionsResource } from "@/modules/forms/admin";
import { ResourcePanel } from "@/shared/admin-kit";
import { Dato } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { isRecordId } from "@/shared/lib/record-id";
import { answerText } from "../../../_kit/answers";
import { ResourcePage } from "../../../_kit/ResourcePage";

// Bandeja de respuestas de un formulario (ADR-037): el listado del kit con el formulario fijado y un
// panel de solo lectura con las respuestas de cada envío (?ver=<id>).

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
  const view = isRecordId(id) ? await getFormView(id) : null;
  if (!view) {
    notFound();
  }
  const search = await searchParams;
  const ver = single(search.ver);
  const basePath = `/admin/formularios/${view.id}/respuestas`;
  const submission = ver && isRecordId(ver) ? await getSubmission(ver) : null;
  const [fecha, nombre, correo, , , consentimiento] = tList("T-936");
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
          closeLabel={t("T-291")}
        >
          <dl className="grid gap-4">
            <Dato
              etiqueta={nombre}
              valor={
                submission.personName ??
                `${submission.firstName ?? ""} ${submission.lastName ?? ""}`.trim()
              }
            />
            <Dato etiqueta={correo} valor={submission.email} />
            <Dato etiqueta={fecha} valor={formatDateTime(submission.createdAt)} />
            <Dato
              etiqueta={consentimiento}
              valor={
                submission.consentAcceptedAt
                  ? formatDateTime(submission.consentAcceptedAt)
                  : tList("T-1058")[1]
              }
            />
            {view.parsedFields.map((field) => (
              <Dato
                key={field.key}
                etiqueta={field.label}
                valor={answerText(submission.answers[field.key])}
              />
            ))}
          </dl>
        </ResourcePanel>
      ) : null}
    </>
  );
}
