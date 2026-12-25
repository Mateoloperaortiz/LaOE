import type { MediaRef } from "@/modules/content";
import type { PublicEdition } from "@/modules/events";
import { TituloAcentuado } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDayMonth } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Afiche, PanelGrafico, SelloRedondo } from "./Afiche";
import { EditionWhenWhere } from "./EditionWhenWhere";
import { rutaEdicion } from "./eventos";
import type { PortadaMomento } from "./momento";
import { OpenAdmissionLabel } from "./OpenAdmissionLabel";
import { PanelPortada } from "./PanelPortada";

type Props = {
  momento: PortadaMomento;
  /** El formulario público de admisión abierto, si lo hay: su enlace y hasta cuándo recibe. */
  admision: { slug: string; closesAt: Date | null } | null;
  proximo: PublicEdition | null;
  portadaProximo: MediaRef | null;
};

function selloDesde() {
  const [arriba, grande] = tList("T-5039");
  return <SelloRedondo arriba={arriba} grande={grande} />;
}

/** «Faltan 3 días», «Falta 1 día» o «Es hoy», en el sello del titular. */
function selloCuenta(dias: number) {
  const [faltan, diasPlural, falta, dia, es, hoy] = tList("T-5036");
  if (dias === 0) {
    return <SelloRedondo arriba={es} grande={hoy} color="naranja" posicion="arriba" />;
  }
  return (
    <SelloRedondo
      arriba={dias === 1 ? falta : faltan}
      grande={String(dias)}
      abajo={dias === 1 ? dia : diasPlural}
      color="naranja"
      posicion="arriba"
    />
  );
}

function AdmissionHero({ admision }: { admision: NonNullable<Props["admision"]> }) {
  return (
    <Afiche
      variante="navy"
      tamano="portada"
      eyebrow={<OpenAdmissionLabel closesAt={admision.closesAt} />}
      titulo={<TituloAcentuado texto={t("T-025")} acento={2} claseAcento="portal-afiche-acento" />}
      bajada={t("T-5556")}
      visual={<PanelGrafico elemento="asterisco">{selloDesde()}</PanelGrafico>}
    >
      <div className="portal-afiche-acciones">
        <Link href={`/f/${admision.slug}`} className="boton-calido">
          {t("T-027")}
        </Link>
        <Link href="/comites" className="boton-secundario">
          {t("T-005")}
        </Link>
      </div>
    </Afiche>
  );
}

function WeekEventHero({
  proximo,
  portada,
  dias,
}: {
  proximo: PublicEdition;
  portada: MediaRef | null;
  dias: number;
}) {
  const [estaSemana, verEvento] = tList("T-5035");
  return (
    <Afiche
      variante="amarillo"
      tamano="portada"
      eyebrow={
        <>
          <span className="portal-afiche-etiqueta">{estaSemana}</span>
          <span>{proximo.event.name}</span>
        </>
      }
      titulo={proximo.name}
      visual={
        <PanelPortada elemento="estrella" portada={portada} nombre={proximo.name}>
          {selloCuenta(dias)}
        </PanelPortada>
      }
    >
      <p className="portal-afiche-fecha">{formatDayMonth(proximo.startsAt)}</p>
      <dl className="portal-afiche-ficha">
        <EditionWhenWhere edition={proximo} />
      </dl>
      <div className="portal-afiche-acciones">
        <Link href={rutaEdicion(proximo)} className="boton-primario">
          {verEvento}
        </Link>
        <Link href="/eventos" className="boton-secundario">
          {t("T-317")}
        </Link>
      </div>
    </Afiche>
  );
}

// El titular de la portada (ADR-189): la convocatoria abierta, la edición de la semana o el lema.
// El momento lo decide `portadaMomento`; aquí solo se dibuja.
export function PortadaTitular({ momento, admision, proximo, portadaProximo }: Props) {
  if (momento.tipo === "convocatoria" && admision) {
    return <AdmissionHero admision={admision} />;
  }
  if (momento.tipo === "evento" && proximo) {
    return <WeekEventHero proximo={proximo} portada={portadaProximo} dias={momento.dias} />;
  }
  return (
    <Afiche
      variante="paper"
      tamano="portada"
      eyebrow={t("T-036")}
      titulo={<TituloAcentuado texto={t("T-002")} acento={2} claseAcento="portal-afiche-acento" />}
      bajada={t("T-5556")}
      visual={<PanelGrafico elemento="bucle-doble">{selloDesde()}</PanelGrafico>}
    >
      <div className="portal-afiche-acciones">
        <Link href="/comites" className="boton-calido">
          {t("T-005")}
        </Link>
        <Link href="/unirse" className="boton-secundario">
          {t("T-1543")}
        </Link>
      </div>
    </Afiche>
  );
}
