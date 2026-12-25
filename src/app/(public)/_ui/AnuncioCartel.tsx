import { excerpt, type PublicAnnouncement } from "@/modules/content";
import { Cartel, type CartelVariante, Elemento } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { EnlaceTarjeta } from "./EnlaceTarjeta";

type Props = {
  anuncio: PublicAnnouncement;
  variante: CartelVariante;
  nivel?: "h2" | "h3";
};

// Tarjeta de la cartelera: cartel tipográfico con fecha, marca de fijado, título enlazado y resumen.
export function AnuncioCartel({ anuncio, variante, nivel = "h3" }: Props) {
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

export function SinAnuncios() {
  return (
    <div className="portal-sin-anuncios">
      <Elemento tipo="asterisco" className="size-12 shrink-0 text-titulo" />
      <p>{t("T-302")}</p>
    </div>
  );
}
