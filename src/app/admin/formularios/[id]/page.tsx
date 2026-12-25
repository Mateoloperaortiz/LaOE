import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { listPipelineOptions } from "@/modules/crm";
import { listEditionOptions } from "@/modules/events";
import { getFormView } from "@/modules/forms";
import { requireAdminActor } from "@/modules/identity";
import { listAllTags } from "@/modules/people";
import { tList } from "@/shared/copy";
import { isRecordId } from "@/shared/lib/record-id";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { ActionsSection } from "./_ui/ActionsSection";
import { FieldPanel } from "./_ui/FieldPanel";
import { FieldsSection } from "./_ui/FieldsSection";
import { FormHeader } from "./_ui/FormHeader";

// Constructor de un formulario (ADR-037): campos tipados con orden y panel por URL, acciones de
// cada respuesta y enlace público. Los datos generales se editan en el listado del kit.

export async function generateMetadata({
  params,
}: PageProps<"/admin/formularios/[id]">): Promise<Metadata> {
  const { id } = await params;
  const view = isRecordId(id) ? await getFormView(id) : null;
  return { title: view ? view.title : tList("T-909")[1] };
}

export default async function Page({ params, searchParams }: PageProps<"/admin/formularios/[id]">) {
  const { id } = await params;
  await requireAdminActor(`/admin/formularios/${id}`);
  const view = isRecordId(id) ? await getFormView(id) : null;
  if (!view) {
    notFound();
  }
  const search = await searchParams;
  const fieldKey = single(search.campo);
  const saved = single(search.guardado);
  const error = single(search.error);
  const [fieldsSaved, actionsSaved] = tList("T-933");
  const [pipelines, editions, tags] = await Promise.all([
    listPipelineOptions(),
    listEditionOptions(),
    listAllTags(),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <FormHeader view={view} />
      <DoneNotice look="box">
        {saved ? (saved === "campos" ? fieldsSaved : actionsSaved) : null}
      </DoneNotice>
      <ErrorNotice look="box">{error && !fieldKey ? error : null}</ErrorNotice>
      <FieldsSection view={view} />
      <ActionsSection view={view} pipelines={pipelines} editions={editions} tags={tags} />
      {fieldKey ? (
        <FieldPanel
          formId={view.id}
          field={
            fieldKey === "nuevo"
              ? undefined
              : view.parsedFields.find((item) => item.key === fieldKey)
          }
          error={error}
        />
      ) : null}
    </div>
  );
}
