import type { PublicEdition } from "@/modules/events";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { CuandoDonde } from "./CuandoDonde";
import { EnlaceTarjeta } from "./EnlaceTarjeta";
import { edicionPasada, rutaEdicion } from "./eventos";

/** Si la edición ya pasó o está por venir. */
export function EstadoEdicion({ pasada }: { pasada: boolean }) {
  return (
    <Insignia fondo={pasada ? "paper" : "amarillo"}>{pasada ? t("T-312") : t("T-311")}</Insignia>
  );
}

export function EdicionTarjeta({ edicion, now }: { edicion: PublicEdition; now: Date }) {
  return (
    <article className="relative flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-5 textura-granito transition-colors hover:bg-fondo-alterno">
      <div className="flex flex-wrap items-center gap-2">
        <EstadoEdicion pasada={edicionPasada(edicion, now)} />
      </div>
      <h3 className="text-titulo-lg">
        <EnlaceTarjeta href={rutaEdicion(edicion)}>{edicion.name}</EnlaceTarjeta>
      </h3>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <CuandoDonde edicion={edicion} rotulo="eyebrow text-xs text-tinta-suave" />
      </dl>
    </article>
  );
}
