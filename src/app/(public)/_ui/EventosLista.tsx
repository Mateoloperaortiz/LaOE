import type { PublicEdition } from "@/modules/events";
import { feedVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { EventoTarjeta } from "./EventoTarjeta";
import type { EventoConPortada } from "./eventos";

/** Los eventos publicados con su próxima edición. */
export function EventosLista({
  eventos,
  proximas,
  nivel = "h3",
}: {
  eventos: EventoConPortada[];
  proximas: Map<string, PublicEdition>;
  nivel?: "h2" | "h3";
}) {
  return (
    <>
      {eventos.length === 0 ? <p>{t("T-5560")}</p> : null}
      <ul className="portal-events grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {eventos.map((evento, index) => (
          <li key={evento.id}>
            <EventoTarjeta
              evento={evento}
              proxima={proximas.get(evento.id) ?? null}
              cover={evento.portada}
              variante={feedVariant(index)}
              nivel={nivel}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
