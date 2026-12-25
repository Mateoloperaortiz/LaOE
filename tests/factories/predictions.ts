import { getDb } from "@/db/client";
import { writtenRow } from "@/db/rows";
import {
  predictionMarket,
  predictionOption,
  predictionPick,
  predictionTicket,
} from "@/modules/predictions/schema";

/**
 * Un pronóstico abierto del partido con una apuesta en juego a su primera opción. `placePredictionAs`
 * solo apuesta antes de que empiece un partido del semestre vigente; esta sirve para uno viejo.
 */
export async function seedBetInPlay(
  bet: { occasionId: string; personId: string; termId: string; stake: number },
  options: readonly string[],
): Promise<void> {
  const { occasionId } = bet;
  const market = await writtenRow(
    getDb()
      .insert(predictionMarket)
      .values({ occasionId, title: "Resultado", status: "OPEN" })
      .returning({ id: predictionMarket.id }),
  );
  const [first] = await getDb()
    .insert(predictionOption)
    .values(options.map((label, sortOrder) => ({ marketId: market.id, label, sortOrder })))
    .returning({ id: predictionOption.id });
  if (!first) throw new Error("seed prediction option");
  const ticket = await writtenRow(
    getDb().insert(predictionTicket).values(bet).returning({ id: predictionTicket.id }),
  );
  await getDb()
    .insert(predictionPick)
    .values({ ticketId: ticket.id, marketId: market.id, optionId: first.id });
}
