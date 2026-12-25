import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function GamesInvite() {
  return (
    <section aria-labelledby="juegos" className="flex flex-col items-start gap-3">
      <h2 id="juegos" className="text-display-md">
        {t("T-2621")}
      </h2>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-3429")}</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/app/juegos" className="boton-secundario">
          {t("T-2625")}
        </Link>
        <Link href="/app/juegos/wordle" className="boton-secundario">
          {t("T-1257")}
        </Link>
      </div>
    </section>
  );
}
