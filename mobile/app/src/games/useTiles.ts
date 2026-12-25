import { game2048Finished } from "@domain/participation/components/game2048-resume";
import { GAME2048_DENIAL_COPY } from "@domain/participation/denial-copy";
import {
  applyGame2048Move,
  GAME2048_RULES_VERSION,
  newGame2048,
  replayGame2048,
} from "@domain/participation/game2048-engine";
import type {
  Game2048Move,
  Game2048Result,
  Game2048RunView,
  Game2048StartedView,
  Game2048StartResult,
  Game2048State,
} from "@domain/participation/game2048-types";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { t } from "../copy";
import { useGame } from "./game";
import { clearGame, saveGame, useSavedRun } from "./savedGame";

export type LiveTiles = {
  run: Game2048StartedView;
  state: Game2048State;
  moves: string;
  resuming: boolean;
};
export type TilesGame = ReturnType<typeof useTiles>;

function restoreTiles(run: Game2048StartedView, saved: unknown): LiveTiles {
  const moves = typeof saved === "string" ? saved : "";
  const state = replayGame2048(run.seed, moves);
  return {
    run,
    state: state ?? newGame2048(run.seed),
    moves: state ? moves : "",
    resuming: true,
  };
}

export function useTiles(onSessionExpired: () => void) {
  const controller = useGame("2048", onSessionExpired);
  const { locked } = controller;
  const [finished, setFinished] = useState<Game2048RunView | null>(null);
  const run = controller.day?.open;
  const [live, setLive] = useSavedRun("2048", GAME2048_RULES_VERSION, run, restoreTiles);
  function finish(board: LiveTiles) {
    controller.send<Game2048Result>(
      "finish",
      { runId: board.run.id, moves: board.moves, requestId: randomUUID() },
      (result) => {
        clearGame("2048");
        setLive(null);
        controller.updateDay((day) => ({
          ...day,
          open: null,
          best: result.ok ? Math.max(day.best, result.run.score) : day.best,
          credited: result.ok && result.run.points > 0 ? result.run : day.credited,
        }));
        if (result.ok) setFinished(result.run);
        else controller.setMessage(t(GAME2048_DENIAL_COPY[result.reason]));
      },
    );
  }
  function begin() {
    controller.send<Game2048StartResult>("start", { requestId: randomUUID() }, (result) => {
      if (!result.ok) {
        controller.setMessage(t(GAME2048_DENIAL_COPY[result.reason]));
        return;
      }
      setFinished(null);
      controller.updateDay((day) => ({ ...day, open: result.run }));
      if (result.run.rulesVersion === GAME2048_RULES_VERSION) {
        setLive({
          run: result.run,
          state: newGame2048(result.run.seed),
          moves: "",
          resuming: false,
        });
      }
    });
  }
  function move(direction: Game2048Move) {
    if (!live || live.resuming || locked || controller.day?.availability !== "AVAILABLE") return;
    const state = applyGame2048Move(live.state, direction);
    if (!state) return;
    const next = { ...live, state, moves: live.moves + direction };
    saveGame("2048", live.run.id, next.moves);
    setLive(next);
    if (game2048Finished(state)) finish(next);
  }
  function resume() {
    if (!live) return;
    setLive({ ...live, resuming: false });
    if (game2048Finished(live.state)) finish(live);
  }
  return {
    controller: controller,
    locked,
    run,
    live,
    done: finished?.day === controller.day?.day ? finished : null,
    playing: !!live && !live.resuming && !locked,
    begin,
    resume,
    finish,
    move,
  };
}
