import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEvent } from "@/modules/events";
import { isRecordId } from "@/shared/lib/record-id";
import { ResourcePage } from "../../../_kit/ResourcePage";
import { editionsWithRegistrationsResource as editionsResource } from "../../../_kit/registry";

async function loadEvent(id: string) {
  return isRecordId(id) ? getEvent(id) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/eventos/[id]/ediciones">): Promise<Metadata> {
  const { id } = await params;
  const event = await loadEvent(id);
  return {
    title: event
      ? `${editionsResource.names.plural} · ${event.name}`
      : editionsResource.names.plural,
  };
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/eventos/[id]/ediciones">) {
  const { id } = await params;
  const event = await loadEvent(id);
  if (!event) {
    notFound();
  }
  return (
    <ResourcePage
      resource={editionsResource}
      searchParams={await searchParams}
      basePath={`/admin/eventos/${event.id}/ediciones`}
      fixedFilters={{ eventId: event.id }}
      title={`${editionsResource.names.plural} · ${event.name}`}
    />
  );
}
