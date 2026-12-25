import type { Metadata } from "next";
import { getPublicMediaRef } from "@/modules/content";
import { findNextPublicEditions, listPublishedEvents } from "@/modules/events";
import { feedVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { paginaMetadata } from "@/shared/lib/seo";
import { CalendarEventIcon } from "@/shared/ui/icons/CalendarEventIcon";
import { Afiche } from "../_ui/Afiche";
import { EventoTarjeta } from "../_ui/EventoTarjeta";
import { findOpenAdmission, PortalCierre } from "../_ui/PortalCierre";

export const metadata: Metadata = paginaMetadata({
  title: t("T-304"),
  description: t("T-014"),
  path: "/eventos",
});

// Catálogo de eventos permanentes con su próxima edición pública.
export default async function EventosPage() {
  const [eventos, admision] = await Promise.all([listPublishedEvents(), findOpenAdmission()]);
  const [proximas, portadas] = await Promise.all([
    findNextPublicEditions(),
    Promise.all(
      eventos.map((evento) =>
        evento.coverAssetId ? getPublicMediaRef(evento.coverAssetId) : Promise.resolve(null),
      ),
    ),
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
        {eventos.length === 0 ? <p>{t("T-5560")}</p> : null}
        <ul className="portal-events grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {eventos.map((evento, index) => (
            <li key={evento.id}>
              <EventoTarjeta
                evento={evento}
                proxima={proximas.get(evento.id) ?? null}
                cover={portadas[index] ?? null}
                variante={feedVariant(index)}
                nivel="h2"
              />
            </li>
          ))}
        </ul>
      </div>
      <PortalCierre admision={admision} />
    </>
  );
}
