"use client";

import { formatCountdown, useCountdown } from "./use-countdown";

// Reloj de la rotación en curso (ADR-089). No se anuncia segundo a segundo a los lectores de pantalla.

type Props = {
  endsAt: string;
  serverNow: string;
  labels: { left: string; done: string };
  className?: string;
};

export function Cronometro({ endsAt, serverNow, labels, className }: Props) {
  const left = useCountdown(endsAt, serverNow);
  return (
    <p className={className} aria-live="off">
      {left > 0 ? (
        <>
          <span className="sr-only">{labels.left} </span>
          <span className="tabular-nums">{formatCountdown(left)}</span>
        </>
      ) : (
        labels.done
      )}
    </p>
  );
}
