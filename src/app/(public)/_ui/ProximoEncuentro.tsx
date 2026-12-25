import { Imagen, type MediaRef } from "@/modules/content";
import type { PublicEdition } from "@/modules/events";
import { BarraTitulo, Cartel } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { EnlaceTarjeta } from "./EnlaceTarjeta";
import { rutaEdicion } from "./eventos";

/** La próxima edición pública en el inicio: con su portada o, si no tiene, como cartel. */
export function ProximoEncuentro({
  edicion,
  portada,
}: {
  edicion: PublicEdition;
  portada: MediaRef | null;
}) {
  const [cuando, donde] = tList("T-307");
  const enlace = <EnlaceTarjeta href={rutaEdicion(edicion)}>{edicion.name}</EnlaceTarjeta>;
  return (
    <section aria-labelledby="proximo" className="flex flex-col gap-8">
      <BarraTitulo color="naranja" className="self-start">
        <span id="proximo">{t("T-008")}</span>
      </BarraTitulo>
      {portada ? (
        <article className="relative grid gap-6 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-4 textura-granito sm:grid-cols-2 sm:p-6">
          <Imagen
            asset={portada}
            alt={t("T-315", { título: edicion.name })}
            sizes="(min-width: 640px) 50vw, 100vw"
            className="aspect-video w-full rounded-[var(--radius-cartel)] object-cover"
          />
          <div className="portal-proximo flex flex-col gap-3">
            <p className="eyebrow text-tinta-suave">{edicion.event.name}</p>
            <h3 className="text-display-md">{enlace}</h3>
            <p className="font-semibold">{formatDateRange(edicion.startsAt, edicion.endsAt)}</p>
            {edicion.location ? <p>{edicion.location}</p> : null}
          </div>
        </article>
      ) : (
        <Cartel
          className="portal-proximo"
          variante="amarillo"
          nivel="h3"
          eyebrow={edicion.event.name}
          titulo={enlace}
          isotipo={false}
        >
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
            <dt className="eyebrow text-xs">{cuando}</dt>
            <dd className="font-semibold">{formatDateRange(edicion.startsAt, edicion.endsAt)}</dd>
            {edicion.location ? (
              <>
                <dt className="eyebrow text-xs">{donde}</dt>
                <dd>{edicion.location}</dd>
              </>
            ) : null}
          </dl>
        </Cartel>
      )}
    </section>
  );
}
