import { listAdmissionPipelineIds } from "@/modules/crm";
import { findOpenPublicFormForPipelines } from "@/modules/forms";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** El formulario público de admisión abierto, si lo hay (ADR-037). */
export function findOpenAdmission() {
  return listAdmissionPipelineIds().then(findOpenPublicFormForPipelines);
}

type Props = {
  admission: { slug: string } | null;
  /** El lema, cuando el titular de la página ya hizo la invitación. */
  showMotto?: boolean;
  /** Evita que el cierre enlace a la propia página de comités. */
  inDirectory?: boolean;
  eventPath?: string;
};

// La portada repite la acción de su titular, incluida la edición de esta semana (ADR-189).
export function PortalClosing({ admission, showMotto = false, inDirectory, eventPath }: Props) {
  const explore = inDirectory
    ? { href: "/eventos", text: t("T-317") }
    : { href: "/comites", text: t("T-005") };
  const primary = admission
    ? { href: `/f/${admission.slug}`, text: t("T-027") }
    : eventPath
      ? { href: eventPath, text: tList("T-5035")[1] }
      : explore;
  const secondary = admission ? explore : { href: "/unirse", text: t("T-1543") };
  return (
    <section
      aria-labelledby="portal-cierre"
      className="cartel portal-afiche portal-cierre"
      data-variante="amarillo"
    >
      <div className="portal-afiche-inner">
        <div className="portal-afiche-texto">
          <h2 id="portal-cierre">
            {t(showMotto || eventPath ? "T-002" : admission ? "T-025" : "T-5559")}
          </h2>
          {!admission && !eventPath ? <p className="font-semibold">{t("T-5550")}</p> : null}
          <div className="portal-afiche-acciones">
            <Link href={primary.href} className="boton-primario">
              {primary.text}
            </Link>
            <Link href={secondary.href} className="boton-secundario">
              {secondary.text}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
