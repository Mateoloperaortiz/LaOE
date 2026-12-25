import "server-only";
import { revalidatePath } from "next/cache";

export function revalidateGame(path: string, points: number): void {
  revalidatePath(path);
  revalidatePath("/app/juegos");
  if (points > 0) {
    revalidatePath("/app/gh-points");
    revalidatePath("/app");
  }
}
