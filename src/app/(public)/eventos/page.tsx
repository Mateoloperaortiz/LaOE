import type { Metadata } from "next";
import { findNextPublicEditions, listPublishedEvents } from "@/modules/events";
import { t } from "@/shared/copy";
import { paginaMetadata } from "@/shared/lib/seo";
import { CalendarEventIcon } from "@/shared/ui/icons/CalendarEventIcon";
import { Afiche } from "../_ui/Afiche";
import { EventosLista } from "../_ui/EventosLista";
import { conPortadas } from "../_ui/eventos";
import { findOpenAdmission, PortalCierre } from "../_ui/PortalCierre";

export const metadata: Metadata = paginaMetadata({
  title: t("T-304"),
  description: t("T-014"),
  path: "/eventos",
});

// Catálogo de eventos permanentes con su próxima edición pública.
export default async function EventosPage() {
  const [eventos, admision] = await Promise.all([listPublishedEvents(), findOpenAdmission()]);
  const [proximas, conPortada] = await Promise.all([
    findNextPublicEditions(),
    conPortadas(eventos),
  ]);
  return (
    <>
      <Afiche
        variante="navy"
        titulo={t("T-304")}
        bajada={t("T-014")}
        visual={
          <a href="/api/ics/publico.ics" className="boton-secundario gap-2 text-center">
            <CalendarEventIcon />
            {t("T-308")}
          </a>
        }
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        <EventosLista eventos={conPortada} proximas={proximas} nivel="h2" />
      </div>
      <PortalCierre admision={admision} />
    </>
  );
}
