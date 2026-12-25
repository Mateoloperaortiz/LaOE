import type { MediaRef } from "@/modules/content";
import type { PublicEdition } from "@/modules/events";
import { TituloAcentuado } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDayMonth } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Afiche, GraphicPanel, RoundSeal } from "./Afiche";
import { EditionWhenWhere } from "./EditionWhenWhere";
import { editionPath } from "./eventos";
import type { HomeMoment } from "./momento";
import { OpenAdmissionLabel } from "./OpenAdmissionLabel";
import { CoverPanel } from "./PanelPortada";

/** El formulario público de admisión abierto: su enlace y hasta cuándo recibe. */
type Admission = { slug: string; closesAt: Date | null };

type Props = {
  moment: HomeMoment;
  admission: Admission | null;
  nextEdition: PublicEdition | null;
  nextCover: MediaRef | null;
};

function foundedSeal() {
  const [top, main] = tList("T-5039");
  return <RoundSeal top={top} main={main} />;
}

/** «Faltan 3 días», «Falta 1 día» o «Es hoy», en el sello del titular. */
function countdownSeal(days: number) {
  const [remainingPlural, dayPlural, remainingSingular, daySingular, is, today] = tList("T-5036");
  if (days === 0) {
    return <RoundSeal top={is} main={today} color="naranja" position="arriba" />;
  }
  return (
    <RoundSeal
      top={days === 1 ? remainingSingular : remainingPlural}
      main={String(days)}
      bottom={days === 1 ? daySingular : dayPlural}
      color="naranja"
      position="arriba"
    />
  );
}

function AdmissionHero({ admission }: { admission: Admission }) {
  return (
    <Afiche
      variant="navy"
      size="portada"
      eyebrow={<OpenAdmissionLabel closesAt={admission.closesAt} />}
      title={
        <TituloAcentuado text={t("T-025")} accentCount={2} accentClass="portal-afiche-acento" />
      }
      lead={t("T-5556")}
      visual={<GraphicPanel element="asterisco">{foundedSeal()}</GraphicPanel>}
    >
      <div className="portal-afiche-acciones">
        <Link href={`/f/${admission.slug}`} className="boton-calido">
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
  nextEdition,
  cover,
  days,
}: {
  nextEdition: PublicEdition;
  cover: MediaRef | null;
  days: number;
}) {
  const [thisWeek, viewEvent] = tList("T-5035");
  return (
    <Afiche
      variant="amarillo"
      size="portada"
      eyebrow={
        <>
          <span className="portal-afiche-etiqueta">{thisWeek}</span>
          <span>{nextEdition.event.name}</span>
        </>
      }
      title={nextEdition.name}
      visual={
        <CoverPanel element="estrella" cover={cover} name={nextEdition.name}>
          {countdownSeal(days)}
        </CoverPanel>
      }
    >
      <p className="portal-afiche-fecha">{formatDayMonth(nextEdition.startsAt)}</p>
      <dl className="portal-afiche-ficha">
        <EditionWhenWhere edition={nextEdition} />
      </dl>
      <div className="portal-afiche-acciones">
        <Link href={editionPath(nextEdition)} className="boton-primario">
          {viewEvent}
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
export function HomeHero({ moment, admission, nextEdition, nextCover }: Props) {
  if (moment.kind === "convocatoria" && admission) {
    return <AdmissionHero admission={admission} />;
  }
  if (moment.kind === "evento" && nextEdition) {
    return <WeekEventHero nextEdition={nextEdition} cover={nextCover} days={moment.days} />;
  }
  return (
    <Afiche
      variant="paper"
      size="portada"
      eyebrow={t("T-036")}
      title={
        <TituloAcentuado text={t("T-002")} accentCount={2} accentClass="portal-afiche-acento" />
      }
      lead={t("T-5556")}
      visual={<GraphicPanel element="bucle-doble">{foundedSeal()}</GraphicPanel>}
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
