import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { collectionFor, loadGamificationSettings } from "@/modules/participation";
import { BadgeUnlock } from "@/modules/participation/components/BadgeUnlock";
import { listAllTerms } from "@/modules/terms";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { controlClass } from "@/shared/ui/field-class";
import { Vacio } from "../../_ui/Vacio";
import { unseenCards } from "../unseen-cards";
import { FamilySection } from "./_ui/FamilySection";
import { SpecialBadges } from "./_ui/SpecialBadges";
import { markSeenAction } from "./actions";

// La colección del miembro (ADR-067): cada familia con sus tres niveles, el progreso sobre toda la
// historia, las ediciones especiales y el diálogo de desbloqueo de lo que todavía no vio. El filtro
// por semestre limita los logros mostrados, no la cuenta.

export const metadata: Metadata = { title: t("T-2471") };

export default async function ColeccionPage({
  searchParams,
}: PageProps<"/app/gh-points/coleccion">) {
  const actor = await requireActor("/app/gh-points/coleccion");
  const settings = await loadGamificationSettings();
  if (!settings.enabled) {
    redirect("/app/gh-points");
  }
  const params = await searchParams;
  const semester = single(params.semestre);
  const [collection, allTerms] = await Promise.all([
    collectionFor(actor.personId, { termId: semester || null }),
    listAllTerms(),
  ]);
  const termCode = new Map(allTerms.map((row) => [row.id, row.code]));
  const back = `/app/gh-points/coleccion${semester ? `?semestre=${semester}` : ""}`;
  const hasAny =
    collection.specials.length > 0 ||
    collection.families.some((family) => family.levels.some((level) => level.achievement !== null));

  return (
    <div className="flex flex-col gap-8">
      <BadgeUnlock unseen={unseenCards(collection.unseen)} onSeen={markSeenAction} />
      <header className="flex flex-col gap-2">
        <h1 className="text-display-lg">{t("T-2471")}</h1>
        <p className="max-w-2xl text-tinta-suave">{t("T-2472")}</p>
        <p className="text-sm text-tinta-suave">{t("T-2494")}</p>
      </header>
      {collection.terms.length > 0 ? (
        <ActionForm key={semester} method="get" className="member-filter">
          <div className="flex flex-col gap-1">
            <label htmlFor="semestre" className="eyebrow text-xs">
              {t("T-2489")}
            </label>
            <select id="semestre" name="semestre" defaultValue={semester} className={controlClass}>
              <option value="">{t("T-2490")}</option>
              {collection.terms.map((id) => (
                <option key={id} value={id}>
                  {termCode.get(id) ?? id}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="boton-secundario">
            {t("T-250")}
          </button>
        </ActionForm>
      ) : null}
      {single(params.error) === "destacadas" ? (
        <p role="alert" className="text-sm text-oe-orange">
          {t("T-2493")}
        </p>
      ) : null}
      {!hasAny ? <Vacio texto={t("T-2500")} elemento="estrella" color="text-oe-blue" /> : null}
      {collection.families.map((family) => (
        <FamilySection key={family.family} family={family} back={back} />
      ))}
      {collection.specials.length > 0 ? <SpecialBadges specials={collection.specials} /> : null}
    </div>
  );
}
