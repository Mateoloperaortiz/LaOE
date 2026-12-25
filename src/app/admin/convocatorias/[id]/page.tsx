import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireGroupOperator } from "@/app/_authz/group";
import { type SearchParams, single } from "@/app/_lib/search";
import { CALL_ENTRY_STATUSES, getCall, listCallEntries } from "@/modules/crm";
import { getFormView } from "@/modules/forms";
import { getGroup } from "@/modules/permanence";
import { t, tLabels, tList } from "@/shared/copy";
import { isRecordId } from "@/shared/lib/record-id";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { CallHeading } from "./_ui/CallHeading";
import { Entries } from "./_ui/Entries";

// Detalle de una convocatoria interna (06-mapa-del-sitio.md, ADR-037): inscritos por estado con
// aceptar, rechazar y promover desde la lista de espera; abrir y cerrar. Lo opera el líder del
// grupo o ADMIN.

export async function generateMetadata({
  params,
}: PageProps<"/admin/convocatorias/[id]">): Promise<Metadata> {
  const { id } = await params;
  const call = isRecordId(id) ? await getCall(id) : null;
  return { title: call?.title ?? tList("T-1016")[1] };
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/convocatorias/[id]">) {
  const { id } = await params;
  const call = isRecordId(id) ? await getCall(id) : null;
  if (!call) {
    notFound();
  }
  const base = `/admin/convocatorias/${id}`;
  const { isAdmin } = await requireGroupOperator(call.groupId, base);
  const search: SearchParams = await searchParams;
  const error = single(search.error);
  const guardado = single(search.guardado) === "1" ? t("T-259") : null;
  const decidida = single(search.decidida);
  const [group, entries, form] = await Promise.all([
    getGroup(call.groupId),
    listCallEntries(id),
    call.formId ? getFormView(call.formId) : null,
  ]);
  const accepted = entries.filter((entry) => entry.status === "ACCEPTED").length;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <CallHeading call={call} group={group} accepted={accepted} isAdmin={isAdmin} />
        <DoneNotice look="box">{decidida ? decidedMessage(decidida) : guardado}</DoneNotice>
        <ErrorNotice look="box">{error}</ErrorNotice>
      </header>
      <Entries
        entries={entries}
        form={form}
        room={call.capacity === null || accepted < call.capacity}
        isAdmin={isAdmin}
      />
    </div>
  );
}

function decidedMessage(status: string): string {
  const labels: Readonly<Record<string, string>> = tLabels("T-899", CALL_ENTRY_STATUSES);
  return t("T-1025", { estado: (labels[status] ?? "").toLowerCase() });
}
