import type { CollectionFamily } from "@/modules/participation";
import { type CopyCode, tList } from "@/shared/copy";

type FactFamily = CollectionFamily["family"];
const FAMILY_CONDITIONS: Record<FactFamily, CopyCode> = {
  EN_PARCHE: "T-2475",
  EXPLORADOR: "T-2477",
  RELAMPAGO: "T-2479",
  PALABRA_A_PALABRA: "T-2481",
};

export function pointLevelLabel(index: number) {
  return tList("T-082")[index] ?? "";
}

export function badgeCondition(family: FactFamily, level: number) {
  return tList(FAMILY_CONDITIONS[family])[level - 1] ?? "";
}
