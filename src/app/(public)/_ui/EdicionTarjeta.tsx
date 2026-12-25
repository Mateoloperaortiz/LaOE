import type { PublicEdition } from "@/modules/events";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { EnlaceTarjeta } from "./EnlaceTarjeta";
import { edicionPasada, rutaEdicion } from "./eventos";

export function EdicionTarjeta({ edicion, now }: { edicion: PublicEdition; now: Date }) {
  const pasada = edicionPasada(edicion, now);
  const [cuando, donde] = tList("T-307");
  return (
    <article className="relative flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-5 textura-granito transition-colors hover:bg-fondo-alterno">
      <div className="flex flex-wrap items-center gap-2">
        <Insignia fondo={pasada ? "paper" : "amarillo"}>
          {pasada ? t("T-312") : t("T-311")}
        </Insignia>
      </div>
      <h3 className="text-titulo-lg">
        <EnlaceTarjeta href={rutaEdicion(edicion)}>{edicion.name}</EnlaceTarjeta>
      </h3>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="eyebrow text-xs text-tinta-suave">{cuando}</dt>
        <dd>{formatDateRange(edicion.startsAt, edicion.endsAt)}</dd>
        {edicion.location ? (
          <>
            <dt className="eyebrow text-xs text-tinta-suave">{donde}</dt>
            <dd>{edicion.location}</dd>
          </>
        ) : null}
      </dl>
    </article>
  );
}
