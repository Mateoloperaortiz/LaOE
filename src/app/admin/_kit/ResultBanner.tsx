import { type SearchParams, single } from "@/app/_lib/search";
import { t } from "@/shared/copy";
import { Banner } from "@/shared/ui/Banner";

/** Cómo terminó la última acción, que vuelve en la URL como `?error=` o `?guardado=1`. */
export function ResultBanner({ query }: { query: SearchParams }) {
  const error = single(query.error);
  if (error) return <Banner tone="error" title={error} />;
  if (single(query.guardado) !== "1") return null;
  return <Banner tone="success" title={t("T-4302")} />;
}
