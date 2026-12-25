import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { collectionFor } from "@/modules/participation";
import { BadgeUnlock } from "@/modules/participation/components/BadgeUnlock";
import { termCodesById } from "@/modules/terms";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { controlClass } from "@/shared/ui/field-class";
import { LabeledControl } from "@/shared/ui/LabeledField";
import { EmptyMessage } from "../../_ui/EmptyMessage";
import { requireGamification } from "../_ui/require-gamification";
import { unseenCards } from "../unseen-cards";
import { FamilySection } from "./_ui/FamilySection";
import { SpecialBadges } from "./_ui/SpecialBadges";
import { markSeenAction } from "./actions";

// El filtro por semestre limita los logros que se muestran, no el progreso (ADR-067).

export const metadata: Metadata = { title: t("T-2471") };

export default async function CollectionPage({
  searchParams,
}: PageProps<"/app/gh-points/coleccion">) {
  const actor = await requireActor("/app/gh-points/coleccion");
  await requireGamification();
  const params = await searchParams;
  const termId = single(params.semestre);
  const [collection, termCodes] = await Promise.all([
    collectionFor(actor.personId, { termId: termId || null }),
    termCodesById(),
  ]);
  const back = `/app/gh-points/coleccion${termId ? `?semestre=${termId}` : ""}`;
  const hasAchievements =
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
        <ActionForm key={termId} method="get" className="member-filter">
          <LabeledControl id="semestre" label={t("T-2489")}>
            <select id="semestre" name="semestre" defaultValue={termId} className={controlClass}>
              <option value="">{t("T-2490")}</option>
              {collection.terms.map((id) => (
                <option key={id} value={id}>
                  {termCodes.get(id) ?? id}
                </option>
              ))}
            </select>
          </LabeledControl>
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
      {!hasAchievements ? (
        <EmptyMessage text={t("T-2500")} element="estrella" color="text-oe-blue" />
      ) : null}
      {collection.families.map((family) => (
        <FamilySection key={family.family} family={family} back={back} />
      ))}
      {collection.specials.length > 0 ? <SpecialBadges specials={collection.specials} /> : null}
    </div>
  );
}
