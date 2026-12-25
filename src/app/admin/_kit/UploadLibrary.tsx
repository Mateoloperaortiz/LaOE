import type { SearchParams } from "@/app/_lib/search";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";

// Lo común de los listados que se llenan subiendo archivos: documentos y medios.

export const LIBRARY_PAGE_SIZE = 20;

/** La búsqueda y la página que trae la dirección. Un parámetro repetido no cuenta (`single` tomaría el primero). */
export function readLibraryQuery(params: SearchParams): { q: string; page: number } {
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const page = typeof params.pagina === "string" ? Number(params.pagina) : 1;
  return { q, page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
}

export function LibraryHeader({
  title,
  description,
  uploadLabel,
  uploadHref,
}: {
  title: string;
  description: string;
  uploadLabel: string;
  uploadHref: string;
}) {
  return (
    <div className="admin-page-header flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-display-lg">{title}</h1>
        <p className="mt-2 max-w-prose text-sm text-tinta-suave">{description}</p>
      </div>
      <Link href={uploadHref} className="boton-calido">
        {uploadLabel}
      </Link>
    </div>
  );
}

export function LibrarySearch({
  id,
  label,
  basePath,
  q,
}: {
  id: string;
  label: string;
  basePath: string;
  q: string;
}) {
  return (
    <ActionForm
      key={q}
      action={basePath}
      method="get"
      className="admin-toolbar flex flex-wrap items-end gap-3"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <input
          id={id}
          name="q"
          type="search"
          defaultValue={q}
          className="w-full rounded-xl border border-borde bg-fondo px-3 py-2"
        />
      </div>
      <button type="submit" className="boton-secundario">
        {t("T-250")}
      </button>
      {q ? (
        <Link href={basePath} className="text-sm underline">
          {t("T-1474")}
        </Link>
      ) : null}
    </ActionForm>
  );
}
