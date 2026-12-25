import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BarSection } from "@/app/_ui/BarSection";
import { excerpt, findPublicPage } from "@/modules/content";
import { findOpenProspectForm } from "@/modules/forms";
import { Elemento } from "@/shared/brand";
import { t } from "@/shared/copy";
import { pageMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Afiche } from "../_ui/Afiche";
import { ContactItem, publicContacts } from "../_ui/ContactItem";
import { OpenAdmissionLabel } from "../_ui/OpenAdmissionLabel";
import { EditablePage } from "../_ui/PaginaEditable";
import { findOpenAdmission } from "../_ui/PortalCierre";
import { isSlug } from "../_ui/slug";

// Páginas fijas y editables del portal (La OE, Unirse, Privacidad y las que el admin cree después).
// Las rutas estáticas (cartelera, eventos, comités) tienen prioridad sobre este segmento.

async function loadPage(slug: string) {
  if (!isSlug(slug)) {
    return null;
  }
  return findPublicPage(slug);
}

export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await loadPage(slug);
  if (!page) {
    return {};
  }
  return pageMetadata({
    title: page.title,
    description: page.status === "PUBLISHED" ? excerpt(page.body, 160) : undefined,
    path: `/${page.slug}`,
  });
}

function OeContact() {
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
async function JoinHero({ title }: { title: string }) {
  const admission = await findOpenAdmission();
  const prospectForm = admission ? null : await findOpenProspectForm();
  const form = admission ?? prospectForm;
  return (
    <Afiche
      variant="navy"
      className="portal-join"
      visual={<Elemento kind="asterisco" className="portal-join-emblem" />}
      title={title}
      eyebrow={
        admission ? (
          <OpenAdmissionLabel closesAt={admission.closesAt} />
        ) : (
          <span className="portal-afiche-etiqueta">{t("T-5550")}</span>
        )
      }
      lead={admission ? null : t(prospectForm ? "T-028" : "T-1548")}
    >
      <div className="portal-afiche-acciones">
        {form ? (
          <Link href={`/f/${form.slug}`} className="boton-calido">
            {t(admission ? "T-027" : "T-868")}
          </Link>
        ) : null}
        <Link href="/comites" className={form ? "boton-secundario" : "boton-calido"}>
          {t("T-005")}
        </Link>
        {!form ? (
          <Link href="/eventos" className="boton-secundario">
            {t("T-317")}
          </Link>
        ) : null}
      </div>
    </Afiche>
  );
}

export default async function PortalPage({ params }: PageProps<"/[slug]">) {
  const { slug } = await params;
  const page = await loadPage(slug);
  if (!page) {
    notFound();
  }
  if (slug === "unirse") {
    return <EditablePage page={page} poster={<JoinHero title={page.title} />} />;
  }
  if (slug === "la-oe") {
    return (
      <EditablePage
        page={page}
        poster={<Afiche variant="navy" title={page.title} lead={t("T-5556")} />}
      >
        <OeContact />
      </EditablePage>
    );
  }
  return <EditablePage page={page} />;
}
