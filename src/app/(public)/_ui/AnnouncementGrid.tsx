import { excerpt, type PublicAnnouncement } from "@/modules/content";
import { Cartel, type CartelVariante, Elemento, feedVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { EnlaceTarjeta } from "./EnlaceTarjeta";

type Props = {
  anuncio: PublicAnnouncement;
  variante: CartelVariante;
  nivel: "h2" | "h3";
};

// Tarjeta de la cartelera: cartel tipográfico con fecha, marca de fijado, título enlazado y resumen.
function AnnouncementCard({ anuncio, variante, nivel }: Props) {
  const resumen = excerpt(anuncio.body, 180);
  return (
    <Cartel
      className="portal-poster"
      variante={variante}
      nivel={nivel}
      isotipo={false}
      eyebrow={
        <>
          {t("T-313", { fecha: formatDate(anuncio.publishedAt) })}
          {anuncio.pinned ? ` · ${t("T-303")}` : null}
        </>
      }
      titulo={<EnlaceTarjeta href={`/cartelera/${anuncio.id}`}>{anuncio.title}</EnlaceTarjeta>}
      {...(resumen ? { subtitulo: resumen } : {})}
    />
  );
}

/** Los anuncios como carteles; `colorOffset` corre el turno de colores cuando otra franja ya usó el primero. */
export function AnnouncementGrid({
  anuncios,
  colorOffset = 0,
  nivel = "h3",
}: {
  anuncios: PublicAnnouncement[];
  colorOffset?: number;
  nivel?: "h2" | "h3";
}) {
  if (anuncios.length === 0) {
    return (
      <div className="portal-sin-anuncios">
        <Elemento tipo="asterisco" className="size-12 shrink-0 text-titulo" />
        <p>{t("T-302")}</p>
      </div>
    );
  }
  return (
    <ul className="grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
      {anuncios.map((anuncio, index) => (
        <li key={anuncio.id}>
          <AnnouncementCard
            anuncio={anuncio}
            variante={feedVariant(index + colorOffset)}
            nivel={nivel}
          />
        </li>
      ))}
    </ul>
  );
}
