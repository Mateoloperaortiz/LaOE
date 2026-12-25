import { t } from "@/shared/copy/client";
import { APP_TIME_ZONE } from "@/shared/lib/dates-pure";

/** «1 punto gamer» o «n puntos gamer», para los textos que reciben un `premio`. */
export function prizeLabel(points: number): string {
  return t(points === 1 ? "T-3478" : "T-3479", { n: points });
}

export function dayLabel(instant: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIME_ZONE,
    day: "numeric",
    month: "long",
  }).format(instant);
}
