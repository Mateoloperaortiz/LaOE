import type { AchievementRow, CollectionFamily } from "@/modules/participation";
import { BadgeArt } from "@/modules/participation/components/BadgeArt";
import { Insignia, Progreso } from "@/shared/brand";
import { type CopyCode, t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { badgeCondition } from "../../point-labels";
import { setFeaturedAction } from "../actions";

type FactFamily = CollectionFamily["family"];

const FAMILY_INDEX: Record<FactFamily, number> = {
  EN_PARCHE: 0,
  EXPLORADOR: 1,
  RELAMPAGO: 2,
  PALABRA_A_PALABRA: 3,
};

const FAMILY_DESCRIPTION: Record<FactFamily, CopyCode> = {
  EN_PARCHE: "T-2474",
  EXPLORADOR: "T-2476",
  RELAMPAGO: "T-2478",
  PALABRA_A_PALABRA: "T-2480",
};

/** El origen del logro con los textos de T-2576 según `sourceKind`. */
function originText(achievement: AchievementRow, origin: string): string {
  const origins = tList("T-2576");
  switch (achievement.sourceKind) {
    case "CHECKIN":
      return origins[0].replace("{actividad}", origin);
    case "CHALLENGE":
      return origins[1].replace("{reto}", origin);
    case "WORDLE":
      // El hecho guarda el día civil ("2026-01-15"); mediodía UTC cae en el día correcto en Bogotá.
      return origins[2].replace("{fecha}", formatDate(new Date(`${origin}T12:00:00Z`)));
    case "HISTORICAL":
      return origins[3];
    default:
      return origins[4];
  }
}

function LevelStatus({
  family,
  level: { achievement, badge, origin },
  back,
}: {
  family: FactFamily;
  level: CollectionFamily["levels"][number];
  back: string;
}) {
  if (!achievement) {
    return (
      <p className="text-sm text-tinta-suave">
        {t("T-2484", { condición: badgeCondition(family, badge.level) })}
      </p>
    );
  }
  if (achievement.revokedAt) {
    return (
      <p className="text-sm text-tinta-suave">
        {t("T-2488", { motivo: t(FAMILY_DESCRIPTION[family]) })}
      </p>
    );
  }
  return (
    <>
      <p className="text-sm text-tinta-suave">
        {t("T-2485", {
          fecha: formatDate(achievement.unlockedAt),
          origen: originText(achievement, origin),
        })}
      </p>
      {achievement.historical ? <p className="text-sm text-tinta-suave">{t("T-2487")}</p> : null}
      <ActionForm action={setFeaturedAction}>
        <input type="hidden" name="achievementId" value={achievement.id} />
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="featured" value={achievement.featuredPosition ? "0" : "1"} />
        <button type="submit" className="boton-secundario text-sm">
          {achievement.featuredPosition ? t("T-2492") : t("T-2491")}
        </button>
      </ActionForm>
    </>
  );
}

function LevelPiece({
  family,
  level,
  back,
}: {
  family: CollectionFamily;
  level: CollectionFamily["levels"][number];
  back: string;
}) {
  const { achievement, badge } = level;
  return (
    <li className="flex items-start gap-4 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4">
      <BadgeArt
        family={family.family}
        level={badge.level}
        unlocked={achievement !== null && achievement.revokedAt === null}
        className="mt-1"
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{t("T-2482", { nivel: badge.level })}</span>
          {achievement?.featuredPosition ? (
            <Insignia fondo="amarillo">{t("T-2502")}</Insignia>
          ) : null}
        </p>
        <LevelStatus family={family.family} level={level} back={back} />
      </div>
    </li>
  );
}

/** Una familia con el progreso sobre toda la historia y sus tres niveles. */
export function FamilySection({ family, back }: { family: CollectionFamily; back: string }) {
  const name = tList("T-2473")[FAMILY_INDEX[family.family]] ?? family.family;
  const { current, next } = family.progress;
  const total = next ?? family.levels.at(-1)?.badge.threshold ?? current;
  const progress = t("T-2483", { n: current, total });
  return (
    <section className="flex flex-col gap-3">
      <header className="flex flex-col gap-1">
        <h2 className="text-display-md">{name}</h2>
        <p className="text-sm text-tinta-suave">{t(FAMILY_DESCRIPTION[family.family])}</p>
      </header>
      <div className="flex flex-col gap-1">
        <Progreso valor={current} maximo={total} nombre={name} etiqueta={progress} />
        <output className="text-sm text-tinta-suave">{progress}</output>
      </div>
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {family.levels.map((level) => (
          <LevelPiece key={level.badge.id} family={family} level={level} back={back} />
        ))}
      </ul>
    </section>
  );
}
