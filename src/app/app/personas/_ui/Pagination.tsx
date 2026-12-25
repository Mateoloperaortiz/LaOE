import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function Pagination({
  page,
  pages,
  hrefFor,
}: {
  page: number;
  pages: number;
  hrefFor: (page: number) => string;
}) {
  if (pages === 1) return null;
  const [previous, next] = tList("T-258");
  return (
    <nav aria-label={t("T-070")} className="flex items-center gap-4">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="boton-secundario text-sm">
          {previous}
        </Link>
      ) : null}
      <span className="text-sm text-tinta-suave">
        {page} / {pages}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className="boton-secundario text-sm">
          {next}
        </Link>
      ) : null}
    </nav>
  );
}
