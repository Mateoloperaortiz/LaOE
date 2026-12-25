import "server-only";
import { revalidatePath } from "next/cache";

/** Refresca un juego y la biblioteca; si la partida pagó, también donde se ven los puntos. */
export function revalidateGame(path: string, points: number): void {
  revalidatePath(path);
  revalidatePath("/app/juegos");
  if (points > 0) {
    revalidatePath("/app/gh-points");
    revalidatePath("/app");
  }
}
