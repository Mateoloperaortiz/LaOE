import type { Metadata } from "next";
import { editionLabel } from "@/modules/events";
import { registrationsResource } from "@/modules/forms/admin";
import { ResourcePage } from "../../../../../_kit/ResourcePage";
import { findEdition, requireEdition } from "../edition";

// Inscritos de una edición (ADR-037): recurso de solo lectura con export de datos personales.

export async function generateMetadata({
  params,
}: PageProps<"/admin/eventos/[id]/ediciones/[edicionId]/inscritos">): Promise<Metadata> {
  const { edicionId } = await params;
  const edicion = await findEdition(edicionId);
  return {
    title: edicion
      ? `${registrationsResource.names.plural} · ${edicion.name}`
      : registrationsResource.names.plural,
  };
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/eventos/[id]/ediciones/[edicionId]/inscritos">) {
  const { id, edicionId } = await params;
  const edicion = await requireEdition(id, edicionId);
  return (
    <ResourcePage
      resource={registrationsResource}
      searchParams={await searchParams}
      basePath={`/admin/eventos/${id}/ediciones/${edicion.id}/inscritos`}
      fixedFilters={{ editionId: edicion.id }}
      title={`${registrationsResource.names.plural} · ${editionLabel(edicion)}`}
    />
  );
}
