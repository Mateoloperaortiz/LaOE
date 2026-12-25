import { listAdmissionPipelineIds } from "@/modules/crm";
import { findOpenPublicFormForPipelines } from "@/modules/forms";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** El formulario público de admisión abierto, si lo hay (ADR-037 regla 5). */
export function findOpenAdmission() {
  return listAdmissionPipelineIds().then(findOpenPublicFormForPipelines);
}

type Props = {
  admision: { slug: string } | null;
  /** El lema, cuando el titular de la página ya hizo la invitación. */
  lema?: boolean;
  /** Evita que el cierre enlace a la propia página de comités. */
  directorio?: boolean;
  evento?: string;
};

// La portada repite la acción de su titular, incluida la edición de esta semana (ADR-189).
export function PortalCierre({ admision, lema = false, directorio, evento }: Props) {
  const explorar = directorio
    ? { href: "/eventos", texto: t("T-317") }
    : { href: "/comites", texto: t("T-005") };
  const principal = admision
    ? { href: `/f/${admision.slug}`, texto: t("T-027") }
    : evento
      ? { href: evento, texto: tList("T-5035")[1] }
      : explorar;
  const secundaria = admision ? explorar : { href: "/unirse", texto: t("T-1543") };
  return (
    <section
      aria-labelledby="portal-cierre"
      className="cartel portal-afiche portal-cierre"
      data-variante="amarillo"
    >
      <div className="portal-afiche-inner">
        <div className="portal-afiche-texto">
          <h2 id="portal-cierre">{t(lema || evento ? "T-002" : admision ? "T-025" : "T-5559")}</h2>
          {!admision && !evento ? <p className="font-semibold">{t("T-5550")}</p> : null}
          <div className="portal-afiche-acciones">
            <Link href={principal.href} className="boton-primario">
              {principal.texto}
            </Link>
            <Link href={secundaria.href} className="boton-secundario">
              {secundaria.texto}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
