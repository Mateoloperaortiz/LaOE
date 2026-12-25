import type { BoosterView, CollectionFamily } from "@/modules/participation";
import { type CopyCode, t, tList } from "@/shared/copy";

type FactFamily = CollectionFamily["family"];
const FAMILY_CONDITIONS: Record<FactFamily, CopyCode> = {
  EN_PARCHE: "T-2475",
  EXPLORADOR: "T-2477",
  RELAMPAGO: "T-2479",
  PALABRA_A_PALABRA: "T-2481",
};

const FAMILY_DESCRIPTIONS: Record<FactFamily, CopyCode> = {
  EN_PARCHE: "T-2474",
  EXPLORADOR: "T-2476",
  RELAMPAGO: "T-2478",
  PALABRA_A_PALABRA: "T-2480",
};

export const familyDescription = (family: FactFamily) => t(FAMILY_DESCRIPTIONS[family]);

/** Cuánto va una familia hacia el nivel que sigue o, si ya los tiene todos, el último. */
export function familyProgress({ progress: { current, next }, levels }: CollectionFamily) {
  const total = next ?? levels.at(-1)?.badge.threshold ?? current;
  return { total, text: t("T-2483", { n: current, total }) };
}

/** De dónde salió un booster: el logro que lo dio o el motivo de quien lo otorgó. */
export function boosterOriginText({ origin }: Pick<BoosterView, "origin">) {
  if (!origin) return null;
  return origin.kind === "MANUAL"
    ? t("T-2468", { motivo: origin.reason })
    : t("T-2467", { origen: origin.label });
}

export function pointLevelLabel(index: number) {
  return tList("T-082")[index] ?? "";
}

export function badgeCondition(family: FactFamily, level: number) {
  return tList(FAMILY_CONDITIONS[family])[level - 1] ?? "";
}
