import { tLabels, tList } from "@/shared/copy";
import { POWER_TYPES, type Power } from "./powers-pure";

export function powerName(power: Power): string {
  return tLabels("T-3040", POWER_TYPES)[power] ?? power;
}

/** El día en minúscula, como lo usan los textos («el jueves»). */
export function dayName(day: number): string {
  return (tList("T-3048")[day - 1] ?? String(day)).toLowerCase();
}
