import type { ReactNode } from "react";
import type { PublicPage } from "@/modules/content";
import { t } from "@/shared/copy";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "./Afiche";
import { Notice } from "./Notice";

type Props = {
  page: PublicPage;
  /** La convocatoria o la presentación de la OE tienen contenido propio incluso sin texto publicado. */
  poster?: ReactNode;
  children?: ReactNode;
};

export function EditablePage({ page, poster: afiche, children }: Props) {
  const hasPublishedBody = page.status === "PUBLISHED" && page.body.trim().length > 0;
  if (afiche && !hasPublishedBody && !children) return afiche;
  return (
    <article>
      {afiche ?? <Afiche variant="navy" title={page.title} />}

      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        {hasPublishedBody ? <Markdown source={page.body} /> : null}
        {hasPublishedBody || afiche ? null : <Notice>{t("T-300")}</Notice>}
        {children}
      </div>
    </article>
  );
}
