import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import {
  abandonSudokuAs,
  finishGame2048As,
  finishSudokuAs,
  getTodayColor,
  getTodayGame2048,
  getTodayPanal,
  getTodaySudoku,
  getTodayWordle,
  nextColorRoundAs,
  startColorAs,
  startGame2048As,
  startPanalAs,
  startSudokuAs,
  startWordleAs,
  submitColorRoundAs,
  submitPanalWordAs,
  submitWordleGuessAs,
} from "@/modules/participation";
import { t } from "@/shared/copy";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../../_lib/access";

const games = z.enum(["wordle", "panal", "2048", "sudoku", "color"]);
const reads = {
  wordle: getTodayWordle,
  panal: getTodayPanal,
  "2048": getTodayGame2048,
  sudoku: getTodaySudoku,
  color: getTodayColor,
};
type Context = { params: Promise<{ game: string }> };

export async function GET(_request: Request, context: Context) {
  const game = games.safeParse((await context.params).game);
  if (!game.success) return mobileJson({ error: t("T-2721") }, 404);
  const actor = await mobileActor(`/app/juegos/${game.data}`);
  if (actor instanceof Response) return actor;
  return mobileJson(await reads[game.data](actor.personId));
}

const guess = z.object({
  gameId: z.string().min(1).max(128),
  guess: z.string().min(1).max(32),
  requestId: z.uuid(),
  expectedAttempt: z.number().int().min(1).max(6),
});
const message = z.object({ command: z.string(), input: z.record(z.string(), z.unknown()) });

export async function POST(request: Request, context: Context) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const game = games.safeParse((await context.params).game);
  if (!game.success) return mobileJson({ error: t("T-2721") }, 404);
  const actor = await mobileActor(`/app/juegos/${game.data}`);
  if (actor instanceof Response) return actor;
  const parsed = message.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 400);
  const { input, command } = parsed.data;
  const who = await actorContext(actor);
  switch (`${game.data}/${command}`) {
    case "wordle/start":
      return mobileJson(await startWordleAs(who));
    case "wordle/guess": {
      const attempt = guess.safeParse(input);
      return mobileJson(
        attempt.success
          ? await submitWordleGuessAs(who, attempt.data)
          : { ok: false, reason: "INVALID_INPUT" },
      );
    }
    case "panal/start":
      return mobileJson(
        typeof input.day === "string"
          ? await startPanalAs(who, input.day)
          : { ok: false, reason: "INVALID_INPUT" },
      );
    case "panal/word":
      return mobileJson(await submitPanalWordAs(who, input));
    case "2048/start":
      return mobileJson(await startGame2048As(who, input));
    case "2048/finish":
      return mobileJson(await finishGame2048As(who, input));
    case "sudoku/start":
      return mobileJson(await startSudokuAs(who, input));
    case "sudoku/finish":
      return mobileJson(await finishSudokuAs(who, input));
    case "sudoku/abandon":
      return mobileJson(await abandonSudokuAs(who, input));
    case "color/start":
      return mobileJson(await startColorAs(who, input));
    case "color/next":
      return mobileJson(await nextColorRoundAs(who, input));
    case "color/submit":
      return mobileJson(await submitColorRoundAs(who, input));
    default:
      return mobileJson({ error: t("T-4357") }, 400);
  }
}
