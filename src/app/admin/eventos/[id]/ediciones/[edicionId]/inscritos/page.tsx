import type { Metadata } from "next";
import { editionLabel } from "@/modules/events";
import { registrationsResource } from "@/modules/forms/admin";
import { ResourcePage } from "../../../../../_kit/ResourcePage";
import { findEdition, requireEdition } from "../edition";

export async function generateMetadata({
  params,
}: PageProps<"/admin/eventos/[id]/ediciones/[edicionId]/inscritos">): Promise<Metadata> {
  const { edicionId: editionId } = await params;
  const edition = await findEdition(editionId);
  return {
    title: edition
      ? `${registrationsResource.names.plural} · ${edition.name}`
      : registrationsResource.names.plural,
  };
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/eventos/[id]/ediciones/[edicionId]/inscritos">) {
  const { id, edicionId: editionId } = await params;
  const edition = await requireEdition(id, editionId);
  return (
    <ResourcePage
      resource={registrationsResource}
      searchParams={await searchParams}
      basePath={`/admin/eventos/${id}/ediciones/${edition.id}/inscritos`}
      fixedFilters={{ editionId: edition.id }}
      title={`${registrationsResource.names.plural} · ${editionLabel(edition)}`}
    />
  );
}
