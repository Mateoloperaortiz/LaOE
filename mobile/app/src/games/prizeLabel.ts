import { t } from "../copy";

export const prizeLabel = (points: number) => t(points === 1 ? "T-3478" : "T-3479", { n: points });
