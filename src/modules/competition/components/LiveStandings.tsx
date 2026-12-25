"use client";

import { useLiveData } from "@/shared/ui/use-live-data";
import styles from "./live-standings.module.css";

// La tabla general de The Games en vivo por SSE (ADR-179, ADR-181): la misma pieza va en la sala de
// operación y, en grande, en la pantalla de presentación. Sin flujo, se queda con lo que llegó.

interface LiveStandingRow {
  rank: number;
  teamId: string;
  number: number;
  name: string;
  color: string | null;
  points: number;
}

type Props = {
  url: string;
  initial: LiveStandingRow[];
  labels: { points: string; empty: string };
  big?: boolean;
};

export function LiveStandings({ url, initial, labels, big = false }: Props) {
  const rows = useLiveData(url, initial);
  if (rows.length === 0) return <p>{labels.empty}</p>;
  return (
    <ol className={styles.tabla} data-grande={big ? "true" : undefined} aria-live="polite">
      {rows.map((row) => (
        <li key={row.teamId} className={styles.fila}>
          <span className={styles.puesto}>{row.rank}</span>
          <span
            className={styles.color}
            aria-hidden="true"
            style={{ background: row.color ?? "currentColor" }}
          />
          <span className={styles.nombre}>
            {row.number} · {row.name}
          </span>
          <span className={styles.puntos}>
            {row.points} <span className={styles.unidad}>{labels.points}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
