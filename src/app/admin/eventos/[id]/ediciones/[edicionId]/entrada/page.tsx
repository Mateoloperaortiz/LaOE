import type { Metadata } from "next";
import { editionLabel } from "@/modules/events";
import { ticketCounts } from "@/modules/forms";
import { requireAdminActor } from "@/modules/identity";
import { QrReader } from "@/modules/participation/components/LectorCarnet";
import { t, tList } from "@/shared/copy";
import { requireEdition } from "../edition";
import { scanTicketAction } from "./actions";

// La puerta de una edición (ADR-187): quien opera escanea la entrada propia de cada inscrito,
// también de quien no es de la OE.

export const metadata: Metadata = { title: tList("T-5025")[0] };

export default async function Page({
  params,
}: PageProps<"/admin/eventos/[id]/ediciones/[edicionId]/entrada">) {
  const { id, edicionId: editionId } = await params;
  await requireAdminActor(`/admin/eventos/${id}/ediciones/${editionId}/entrada`);
  const edition = await requireEdition(id, editionId);
  const counts = await ticketCounts(edition.id);
  const [title, description] = tList("T-5025");
  const [scan, stop, upload] = tList("T-616");
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="admin-page-title">
          {title} · {editionLabel(edition)}
        </h1>
        <p className="text-tinta-secundaria">{description}</p>
      </header>
      <output className="block text-lg font-semibold">
        {t("T-5029", { adentro: counts.inside, total: counts.total })}
      </output>
      <section aria-label={scan} className="flex flex-col gap-3">
        <QrReader
          labels={{
            scan,
            stop,
            upload,
            cameraError: t("T-617"),
            photoError: t("T-3256"),
            scanError: t("T-3251"),
          }}
          onScan={scanTicketAction.bind(null, id, edition.id)}
        />
      </section>
    </div>
  );
}
