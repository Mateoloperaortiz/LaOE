import { Imagen } from "@/modules/content";
import type { PublicEdition } from "@/modules/events";
import { Cartel, type CartelVariante } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { EnlaceTarjeta } from "./EnlaceTarjeta";
import type { EventoConPortada } from "./eventos";

type Props = {
  evento: EventoConPortada;
  proxima: PublicEdition | null;
  variante: CartelVariante;
  nivel: "h2" | "h3";
};

// Tarjeta de un evento: portada si la tiene, cartel tipográfico si no; la próxima edición o
// "Fecha por confirmar".
export function EventoTarjeta({ evento, proxima, variante, nivel }: Props) {
  const eyebrow = proxima ? `${t("T-311")} · ${formatDate(proxima.startsAt)}` : t("T-021");
  const Titulo = nivel;
  const enlace = <EnlaceTarjeta href={`/eventos/${evento.slug}`}>{evento.name}</EnlaceTarjeta>;
  if (evento.portada) {
    return (
      <article className="relative flex flex-col gap-3">
        <Imagen
          asset={evento.portada}
          alt={t("T-315", { título: evento.name })}
          sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
          className="aspect-video w-full rounded-[var(--radius-cartel)] border border-borde object-cover"
        />
        <p className="eyebrow text-tinta-suave">{eyebrow}</p>
        <Titulo className="text-display-md">{enlace}</Titulo>
        {evento.summary ? <p className="max-w-prose">{evento.summary}</p> : null}
      </article>
    );
  }
  return (
    <Cartel
      className={proxima ? "portal-poster" : "portal-poster portal-poster-compacto"}
      variante={variante}
      nivel={nivel}
      eyebrow={
        <span className="flex items-start justify-between gap-2">
          {eyebrow}
          <ArrowRightIcon size={18} />
        </span>
      }
      titulo={enlace}
      {...(evento.summary ? { subtitulo: evento.summary } : {})}
    />
  );
}
