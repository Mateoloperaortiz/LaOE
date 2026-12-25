import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listActiveMemberRefs } from "@/modules/people";
import { findTermContaining } from "@/modules/terms";
import { t } from "@/shared/copy";
import { splitTitleBody } from "@/shared/copy/render";
import { dayKeyFor } from "@/shared/lib/dates-pure";
import { wordleGame } from "../schema";
import { enqueueInBatches } from "./notification-batches";

// Aviso diario del Wordle (ADR-074) a los activos y honorarios que no han abierto la partida. comms
// lo entrega por push con la preferencia `pushWordle` y descarta a quien ya recibió la clave del día.

interface WordleReminderResult {
  day: string;
  audience: number;
  enqueued: number;
}

/** Un tick del programado `wordle`; `now` es la hora del tick (el scheduler la manda en `at`). */
export async function runWordleReminder(now = new Date()): Promise<WordleReminderResult> {
  const day = dayKeyFor(now);
  const db = getDb();
  const term = await findTermContaining(day, db);
  // La misma condición de `AVAILABLE` (ADR-041): sin esto el push abre un tablero apagado.
  if (!term || term.pointsClosedAt) {
    return { day, audience: 0, enqueued: 0 };
  }
  const [members, games] = await Promise.all([
    listActiveMemberRefs({ includeHonorary: true }),
    db.select({ personId: wordleGame.personId }).from(wordleGame).where(eq(wordleGame.day, day)),
  ]);
  const played = new Set(games.map((row) => row.personId));
  const recipients = members
    .filter((ref) => !ref.anonymized && !played.has(ref.personId))
    .map((ref) => ref.personId);
  const enqueued = await enqueueInBatches(
    recipients,
    {
      kind: "WORDLE",
      ...splitTitleBody(t("T-2620")),
      url: "/app/juegos/wordle",
      tag: "wordle",
      dedupeKey: `wordle:${day}`,
    },
    `wordle-reminder:${day}`,
  );
  return { day, audience: recipients.length, enqueued };
}
