import { z } from "zod";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { submitWordleGuess } from "@/app/_lib/wordle-guess";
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

const message = z.object({ command: z.string(), input: z.record(z.string(), z.unknown()) });

type GameCommand = (who: CommandActor, input: Record<string, unknown>) => unknown;
const commands: Record<string, GameCommand> = {
  "wordle/start": (who) => startWordleAs(who),
  "wordle/guess": submitWordleGuess,
  "panal/start": (who, { day }) =>
    typeof day === "string" ? startPanalAs(who, day) : { ok: false, reason: "INVALID_INPUT" },
  "panal/word": submitPanalWordAs,
  "2048/start": startGame2048As,
  "2048/finish": finishGame2048As,
  "sudoku/start": startSudokuAs,
  "sudoku/finish": finishSudokuAs,
  "sudoku/abandon": abandonSudokuAs,
  "color/start": startColorAs,
  "color/next": nextColorRoundAs,
  "color/submit": submitColorRoundAs,
};

export async function POST(request: Request, context: Context) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const game = games.safeParse((await context.params).game);
  if (!game.success) return mobileJson({ error: t("T-2721") }, 404);
  const actor = await mobileActor(`/app/juegos/${game.data}`);
  if (actor instanceof Response) return actor;
  const parsed = message.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 400);
  const { input, command: name } = parsed.data;
  const id = `${game.data}/${name}`;
  const command = Object.hasOwn(commands, id) ? commands[id] : undefined;
  if (!command) return mobileJson({ error: t("T-4357") }, 400);
  return mobileJson(await command(await actorContext(actor), input));
}
