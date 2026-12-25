import { game2048Finished } from "@domain/participation/components/game2048-resume";
import {
  applyGame2048Move,
  GAME2048_MAX_MOVES,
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
import { useEffect, useState } from "react";
import { t } from "../copy";
import { tilesError } from "./errors";
import { useGame } from "./game";
import { clearGame, readGame, saveGame } from "./savedGame";

export type LiveTiles = {
  run: Game2048StartedView;
  state: Game2048State;
  moves: string;
  resuming: boolean;
};
export type TilesGame = ReturnType<typeof useTiles>;

export function useTiles(onSessionExpired: () => void) {
  const c = useGame("2048", onSessionExpired);
  const { locked } = c;
  const [live, setLive] = useState<LiveTiles | null>(null);
  const [finished, setFinished] = useState<Game2048RunView | null>(null);
  const run = c.day?.open;
  const adopted = live?.run.id;
  useEffect(() => {
    if (!run) {
      setLive(null);
      return;
    }
    if (adopted === run.id) return;
    let current = true;
    void readGame("2048", run.id).then((raw) => {
      if (!current || run.rulesVersion !== GAME2048_RULES_VERSION) return;
      const moves = typeof raw === "string" ? raw : "";
      const restored = moves.length <= GAME2048_MAX_MOVES ? replayGame2048(run.seed, moves) : null;
      setLive((previous) =>
        previous?.run.id === run.id
          ? previous
          : {
              run,
              state: restored ?? newGame2048(run.seed),
              moves: restored ? moves : "",
              resuming: true,
            },
      );
    });
    return () => {
      current = false;
    };
  }, [run, adopted]);
  function finish(board: LiveTiles) {
    c.send<Game2048Result>(
      "finish",
      { runId: board.run.id, moves: board.moves, requestId: randomUUID() },
      (result) => {
        clearGame("2048");
        setLive(null);
        c.setDay(
          (day) =>
            day && {
              ...day,
              open: null,
              best: result.ok ? Math.max(day.best, result.run.score) : day.best,
              credited: result.ok && result.run.points > 0 ? result.run : day.credited,
            },
        );
        if (result.ok) setFinished(result.run);
        else c.setMessage(t(tilesError[result.reason]));
      },
    );
  }
  function begin() {
    c.send<Game2048StartResult>("start", { requestId: randomUUID() }, (result) => {
      if (!result.ok) {
        c.setMessage(t(tilesError[result.reason]));
        return;
      }
      setFinished(null);
      c.setDay((day) => day && { ...day, open: result.run });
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
    if (!live || live.resuming || locked || c.day?.availability !== "AVAILABLE") return;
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
    controller: c,
    locked,
    run,
    live,
    done: finished?.day === c.day?.day ? finished : null,
    playing: !!live && !live.resuming && !locked,
    begin,
    resume,
    finish,
    move,
  };
}
