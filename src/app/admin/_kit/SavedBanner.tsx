import { t } from "@/shared/copy";
import { Banner } from "@/shared/ui/Banner";

/** Cómo salió lo último que se envió: el error o que quedó guardado. */
export function SavedBanner({ error, saved }: { error: string; saved: boolean }) {
  if (error) return <Banner tone="error" title={error} />;
  return saved ? <Banner tone="exito" title={t("T-4302")} /> : null;
}
