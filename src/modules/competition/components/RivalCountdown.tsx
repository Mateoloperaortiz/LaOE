"use client";

import { formatCountdown, useCountdown } from "./use-countdown";

// «El adversario empieza 1 min tarde» (ADR-098): cuánto le falta al rival para arrancar. Solo el
// estado es región viva: se anuncia al cambiar, no cada segundo.

type Props = {
  startsAt: string;
  serverNow: string;
  labels: { waiting: string; ready: string };
};

export function RivalCountdown({ startsAt, serverNow, labels }: Props) {
  const left = useCountdown(startsAt, serverNow);
  return (
    <div className="flex items-baseline justify-between gap-3 rounded-lg border-2 border-oe-orange px-3 py-2">
      <output className="block font-semibold">{left > 0 ? labels.waiting : labels.ready}</output>
      {left > 0 ? <p className="text-display-md tabular-nums">{formatCountdown(left)}</p> : null}
    </div>
  );
}
