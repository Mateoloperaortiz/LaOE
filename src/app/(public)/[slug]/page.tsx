import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { excerpt, findPublicPage } from "@/modules/content";
import { findOpenProspectForm } from "@/modules/forms";
import { BarraTitulo, Elemento } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { paginaMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Afiche } from "../_ui/Afiche";
import { PaginaEditable } from "../_ui/PaginaEditable";
import { findOpenAdmission } from "../_ui/PortalCierre";

// Páginas fijas y editables del portal (La OE, Unirse, Privacidad y las que el admin cree después).
// Las rutas estáticas (cartelera, eventos, comités) tienen prioridad sobre este segmento.

const SLUG = /^[a-z0-9-]{2,60}$/;

async function cargar(slug: string) {
  if (!SLUG.test(slug)) {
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
  const contacto = tList("T-013").filter((item) => item !== "redes"); // redes: por confirmar (T-013)
  return (
    <section aria-labelledby="contacto" className="flex flex-col gap-5">
      <BarraTitulo color="amarillo" className="self-start">
        <span id="contacto">{t("T-321")}</span>
      </BarraTitulo>
      <ul className="flex list-none flex-col gap-1 p-0 text-lg">
        {contacto.map((item) => (
          <li key={item}>{item.includes("@") ? <a href={`mailto:${item}`}>{item}</a> : item}</li>
        ))}
      </ul>
    </section>
  );
}

// El estado y el siguiente paso se muestran juntos incluso sin cuerpo editorial (ADR-037).
async function Unirse({ title }: { title: string }) {
  const admision = await findOpenAdmission();
  const prospecto = admision ? null : await findOpenProspectForm();
  const [abierta, cierre] = t("T-5034", {
    fecha: admision?.closesAt ? formatDate(admision.closesAt) : "",
  }).split(" · ");
  const formulario = admision ?? prospecto;
  return (
    <Afiche
      variante="navy"
      className="portal-join"
      visual={<Elemento tipo="asterisco" className="portal-join-emblem" />}
      titulo={title}
      eyebrow={
        <>
          <span className="portal-afiche-etiqueta">{admision ? abierta : t("T-5550")}</span>
          {admision?.closesAt ? <span>{cierre}</span> : null}
        </>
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
