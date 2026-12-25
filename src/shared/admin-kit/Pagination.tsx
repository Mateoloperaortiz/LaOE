import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

type Props = {
  page: number;
  totalPages: number;
  hrefFor(page: number): string;
};

export function Pagination({ page, totalPages, hrefFor }: Props) {
  if (totalPages <= 1) {
    return null;
  }
  const summary = t("T-257", { n: page, total: totalPages });
  const [previous, next] = tList("T-258");
  return (
    <nav
      aria-label={summary}
      className="admin-pagination flex flex-wrap items-center justify-between gap-4 text-sm"
    >
      <span className="text-tinta-suave" aria-live="polite">
        {summary}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link
            href={hrefFor(page - 1)}
            rel="prev"
            className="boton-secundario min-h-11 px-4 py-2 text-sm"
          >
            {previous}
          </Link>
        ) : null}
        {page < totalPages ? (
          <Link
            href={hrefFor(page + 1)}
            rel="next"
            className="boton-secundario min-h-11 px-4 py-2 text-sm"
          >
            {next}
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
