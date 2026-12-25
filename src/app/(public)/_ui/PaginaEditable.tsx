import type { ReactNode } from "react";
import type { PublicPage } from "@/modules/content";
import { t } from "@/shared/copy";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "./Afiche";
import { Aviso } from "./Aviso";

type Props = {
  pagina: PublicPage;
  /** La convocatoria o la presentación de la OE tienen contenido propio incluso sin texto publicado. */
  afiche?: ReactNode;
  children?: ReactNode;
};

// Página fija del portal: título con barra, cuerpo en Markdown o "en preparación" mientras esté en borrador.
export function PaginaEditable({ pagina, afiche, children }: Props) {
  const publicada = pagina.status === "PUBLISHED" && pagina.body.trim().length > 0;
  if (afiche && !publicada && !children) return afiche;
  return (
    <article>
      {afiche ?? <Afiche variante="navy" titulo={pagina.title} />}

      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        {publicada ? (
          <Markdown source={pagina.body} />
        ) : afiche ? null : (
          <Aviso>{t("T-300")}</Aviso>
        )}
        {children}
      </div>
    </article>
  );
}
