import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BarSection } from "@/app/_ui/BarSection";
import { excerpt, findPublicPage } from "@/modules/content";
import { findOpenProspectForm } from "@/modules/forms";
import { Elemento } from "@/shared/brand";
import { t } from "@/shared/copy";
import { paginaMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Afiche } from "../_ui/Afiche";
import { ContactItem, publicContacts } from "../_ui/ContactItem";
import { OpenAdmissionLabel } from "../_ui/OpenAdmissionLabel";
import { PaginaEditable } from "../_ui/PaginaEditable";
import { findOpenAdmission } from "../_ui/PortalCierre";
import { isSlug } from "../_ui/slug";

// Páginas fijas y editables del portal (La OE, Unirse, Privacidad y las que el admin cree después).
// Las rutas estáticas (cartelera, eventos, comités) tienen prioridad sobre este segmento.

async function cargar(slug: string) {
  if (!isSlug(slug)) {
    return null;
  }
  return findPublicPage(slug);
}

export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const pagina = await cargar(slug);
  if (!pagina) {
    return {};
  }
  return paginaMetadata({
    title: pagina.title,
    description: pagina.status === "PUBLISHED" ? excerpt(pagina.body, 160) : undefined,
    path: `/${pagina.slug}`,
  });
}

function ContactoOE() {
  return (
    <BarSection id="contacto" color="amarillo" title={t("T-321")} gap={5}>
      <ul className="flex list-none flex-col gap-1 p-0 text-lg">
        {publicContacts().map((item) => (
          <li key={item}>
            <ContactItem value={item} />
          </li>
        ))}
      </ul>
    </BarSection>
  );
}

// El estado y el siguiente paso se muestran juntos incluso sin cuerpo editorial (ADR-037).
async function Unirse({ title }: { title: string }) {
  const admision = await findOpenAdmission();
  const prospecto = admision ? null : await findOpenProspectForm();
  const formulario = admision ?? prospecto;
  return (
    <Afiche
      variante="navy"
      className="portal-join"
      visual={<Elemento tipo="asterisco" className="portal-join-emblem" />}
      titulo={title}
      eyebrow={
        admision ? (
          <OpenAdmissionLabel closesAt={admision.closesAt} />
        ) : (
          <span className="portal-afiche-etiqueta">{t("T-5550")}</span>
        )
      }
      bajada={admision ? null : t(prospecto ? "T-028" : "T-1548")}
    >
      <div className="portal-afiche-acciones">
        {formulario ? (
          <Link href={`/f/${formulario.slug}`} className="boton-calido">
            {t(admision ? "T-027" : "T-868")}
          </Link>
        ) : null}
        <Link href="/comites" className={formulario ? "boton-secundario" : "boton-calido"}>
          {t("T-005")}
        </Link>
        {!formulario ? (
          <Link href="/eventos" className="boton-secundario">
            {t("T-317")}
          </Link>
        ) : null}
      </div>
    </Afiche>
  );
}

export default async function PaginaPublica({ params }: PageProps<"/[slug]">) {
  const { slug } = await params;
  const pagina = await cargar(slug);
  if (!pagina) {
    notFound();
  }
  if (slug === "unirse") {
    return <PaginaEditable pagina={pagina} afiche={<Unirse title={pagina.title} />} />;
  }
  if (slug === "la-oe") {
    return (
      <PaginaEditable
        pagina={pagina}
        afiche={<Afiche variante="navy" titulo={pagina.title} bajada={t("T-5556")} />}
      >
        <ContactoOE />
      </PaginaEditable>
    );
  }
  return <PaginaEditable pagina={pagina} />;
}
